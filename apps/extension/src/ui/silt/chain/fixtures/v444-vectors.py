# SPDX-License-Identifier: GPL-3.0-or-later
# Compose vectors for the 14 site calls reviewed up to 4.4.4 (order book, NPoS staking, alpha
# stake, subnet registration), as tier1-vectors.py makes them for tier 1. siltcli 2.0 builds each
# call, with its own intent where it has one and its own call builder where it has none
# (Staking.set_payee, Staking.bond_extra), and siltcli's own codec encodes it, with Silt mainnet's
# spec 508 and spec 510 metadata. The wallet's test (v444Vectors450.test.ts) composes the same call
# from a site's arguments and must get the very same bytes at both. No chain, no network, no keys.
#
# Run from siltcli's sdk/python (silt-subtensor-cli, branch silt/siltcli-v2):
#   .venv/bin/python -I <this file> <fixtures dir> > <fixtures dir>/v444-vectors.json
import asyncio
import gzip
import json
import os
import subprocess
import sys
from types import SimpleNamespace

sys.path.insert(0, os.getcwd())  # siltcli's sdk/python: `silt` and its test harness

from silt._transport.codec import RuntimeCodec  # noqa: E402
from silt.intents.registry import build  # noqa: E402
from silt.npos_calls import Staking, payee_param  # noqa: E402
from tests.harness.fake_substrate import FakeSubstrate  # noqa: E402
import silt_core  # noqa: E402

FIXTURES = sys.argv[1]


def codec_at(spec: int):
    info = json.load(open(os.path.join(FIXTURES, f"mainnet-{spec}-metadata.json")))
    raw = gzip.open(os.path.join(FIXTURES, f"mainnet-{spec}-metadata.scale.gz")).read()
    inner = raw[1 + [1, 2, 4][raw[1] & 3] :]  # Option<OpaqueMetadata>: Some, then a compact length
    return info, RuntimeCodec(
        inner,
        spec_version=info["specVersion"],
        transaction_version=info["transactionVersion"],
        spec_name=info["specName"],
        ss58_format=42,
    )


INFO, CODEC = {}, {}
for spec in (508, 510):
    INFO[spec], CODEC[spec] = codec_at(spec)

# Public dev keys as fixed addresses (never funded on Silt), as in tier1-vectors.py.
HOTKEY = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY"
OTHER_HOTKEY = "5FHneW46xGXgs5mUiveU4sbTyGBzmstUspZC92UhjJM694ty"


def _key(address: str) -> bytes:
    k = silt_core.ss58_decode(address)
    return bytes.fromhex(k.removeprefix("0x")) if isinstance(k, str) else bytes(k)


SIGNER = SimpleNamespace(ss58_address=HOTKEY, public_key=_key(HOTKEY))

# (wallet call, siltcli op or builder, siltcli fields)
CASES = [
    # ---- order book: resting offers (rest, so nothing is read from a book) ----
    ("OrderBook.place_offer", "market_buy", {"netuid": 8, "amount_silt": "2", "price": "0.05", "rest": True}),
    (
        "OrderBook.place_offer",
        "market_sell",
        {"netuid": 8, "amount_alpha": "3", "price": "0.07", "from_hotkey": HOTKEY, "rest": True},
    ),
    ("OrderBook.update_offer", "update_offer", {"offer_id": 42, "price": "0.06", "amount": "1.5"}),
    ("OrderBook.update_offer", "update_offer", {"offer_id": 42, "price": "0.06"}),
    ("OrderBook.cancel_offer", "cancel_offer", {"offer_id": 42}),
    # ---- NPoS staking ----
    ("Staking.bond", "bond", {"amount_silt": "10", "payee": "Staked"}),
    ("Staking.bond", "bond", {"amount_silt": "10", "payee": "Stash"}),
    ("Staking.bond_extra", "builder:bond_extra", {"max_additional": 2_500_000_000}),
    ("Staking.nominate", "nominate", {"validators": [HOTKEY, OTHER_HOTKEY]}),
    ("Staking.unbond", "unbond", {"amount_silt": "1.25"}),
    ("Staking.withdraw_unbonded", "withdraw_unbonded", {}),
    ("Staking.chill", "chill", {}),
    ("Staking.set_payee", "builder:set_payee", {"payee": "Staked"}),
    ("Staking.set_payee", "builder:set_payee", {"payee": "Stash"}),
    ("Staking.payout_stakers", "payout_stakers", {"validator_ss58": HOTKEY, "eras": [12]}),
    # ---- alpha stake and subnet registration ----
    ("SubtensorModule.stake_alpha", "stake_alpha", {"netuid": 8, "amount_alpha": "0.5", "hotkey_ss58": HOTKEY}),
    ("SubtensorModule.unstake_alpha", "unstake_alpha", {"netuid": 8, "amount_alpha": "0.5", "hotkey_ss58": HOTKEY}),
    ("SubtensorModule.register_network", "register_subnet", {"hotkey_ss58": OTHER_HOTKEY}),
]


def plain(v):
    # a site sends integers past 2^53 as decimal strings (WALLET-DAPP-API.md "Units")
    if isinstance(v, int) and not isinstance(v, bool) and abs(v) > 2**53:
        return str(v)
    if isinstance(v, (bytes, bytearray)):
        return "0x" + bytes(v).hex()
    if isinstance(v, dict):
        return {k: plain(x) for k, x in v.items()}
    if isinstance(v, (list, tuple)):
        return [plain(x) for x in v]
    return v


def fake_chain(bonded: bool):
    # update_offer reads the offer it changes: offer 42, an open sell of 3 alpha on subnet 8
    fake = FakeSubstrate()
    fake.seed_runtime(
        "OrderBookRuntimeApi",
        "offer",
        {
            "id": 42,
            "owner": HOTKEY,
            "netuid": 8,
            "side": "Sell",
            "amount": 3 * 10**9,
            "price": {"n": 7, "d": 100},
            "stake_to": None,
        },
    )
    # bond is a first bond (no bond yet; bond_extra is the builder's case); the others need one
    if not bonded:
        fake.seed("Staking", "Bonded", [HOTKEY], None)
    return fake


async def call_for(op: str, fields: dict):
    if op == "builder:bond_extra":
        c = Staking.bond_extra(**fields)
    elif op == "builder:set_payee":
        c = Staking.set_payee(payee_param(fields["payee"]))
    else:
        built = await build(op, fields).build(fake_chain(bonded=op != "bond"), SIGNER)
        # an intent may return BuiltCall(call, extras); only the call is compared
        return getattr(built, "call", built)
    return c.module, c.function, c.params


async def main():
    out = []
    for name, op, fields in CASES:
        module, function, params = await call_for(op, fields)
        if f"{module}.{function}" != name:
            raise SystemExit(f"{op} built {module}.{function}, not {name}")
        out.append(
            {
                "call": name,
                "siltcli": {"op": op, "fields": fields},
                "params": plain(params),
                "bytes": {
                    str(spec): "0x" + CODEC[spec].compose_call(module, function, params).data.hex()
                    for spec in CODEC
                },
            }
        )
    commit = subprocess.run(
        ["git", "rev-parse", "HEAD"], capture_output=True, text=True, check=True
    ).stdout.strip()
    json.dump(
        {
            "specVersions": sorted(CODEC),
            "genesis": INFO[508]["genesis"],
            "siltcli": commit,
            "cases": out,
        },
        sys.stdout,
        indent=1,
        ensure_ascii=False,
    )
    print()


asyncio.run(main())
