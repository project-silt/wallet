# SPDX-License-Identifier: GPL-3.0-or-later
# Tier 1 compose vectors (4.5.0 spec, rule 2c): for each case, siltcli 2.0's own intent builds the
# call and siltcli's own codec encodes it with Silt mainnet's spec 508 metadata
# (mainnet-508-metadata.*). The wallet's test (tier1Vectors.test.ts) composes the same call from a
# site's arguments and must get the very same bytes. No chain, no network, no keys.
#
# Run from siltcli's sdk/python (silt-subtensor-cli, branch silt/siltcli-v2):
#   .venv/bin/python -I <this file> <fixtures dir> > <fixtures dir>/tier1-vectors-508.json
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
from tests.harness.fake_substrate import FakeSubstrate  # noqa: E402
import silt_core  # noqa: E402

FIXTURES = sys.argv[1]
info = json.load(open(os.path.join(FIXTURES, "mainnet-508-metadata.json")))
raw = gzip.open(os.path.join(FIXTURES, "mainnet-508-metadata.scale.gz")).read()
inner = raw[1 + [1, 2, 4][raw[1] & 3] :]  # Option<OpaqueMetadata>: Some, then a compact length
codec = RuntimeCodec(
    inner,
    spec_version=info["specVersion"],
    transaction_version=info["transactionVersion"],
    spec_name=info["specName"],
    ss58_format=42,
)

# A fixed hotkey for the calls that name one (Alice's dev key: public, never funded on Silt).
HOTKEY = "5GrwvaEF5zXb26Fz9rcQpDWS57CtERHpNehXCPcNoHGKutQY"
# and Bob's, for a second one
OTHER_HOTKEY = "5FHneW46xGXgs5mUiveU4sbTyGBzmstUspZC92UhjJM694ty"

def _key(address: str) -> bytes:
    k = silt_core.ss58_decode(address)
    return bytes.fromhex(k.removeprefix("0x")) if isinstance(k, str) else bytes(k)


# The signer, as a public view only (an address and a public key, no secret): some intents read
# the signer's own state (validate reads its bond) or sign as the hotkey (set_weights).
SIGNER = SimpleNamespace(ss58_address=HOTKEY, public_key=_key(HOTKEY))

# (wallet call, siltcli op, siltcli fields). Each batch adds its cases in its own reviewed change.
CASES = [
    # ---- batch A: account switches and the key-change calls ----
    ("SubtensorModule.set_reject_staking_hotkey_growth", "set_reject_staking_hotkey_growth", {"enabled": True}),
    ("SubtensorModule.set_reject_staking_hotkey_growth", "set_reject_staking_hotkey_growth", {"enabled": False}),
    ("SubtensorModule.set_reject_locked_alpha", "set_reject_locked_alpha", {"enabled": True}),
    ("SubtensorModule.set_reject_locked_alpha", "set_reject_locked_alpha", {"enabled": False}),
    ("SubtensorModule.clear_coldkey_swap_announcement", "clear_coldkey_swap_announcement", {}),
    ("SubtensorModule.dispute_coldkey_swap", "dispute_coldkey_swap", {}),
    (
        "SubtensorModule.release_own_coldkey_swap_destination_reservation",
        "release_own_coldkey_swap_destination_reservation",
        {},
    ),
    # ---- batch B: publishing a miner's or validator's endpoints (operator calls) ----
    ("SubtensorModule.serve_axon", "serve_axon", {"netuid": 8, "ip": "203.0.113.7", "port": 8091}),
    (
        "SubtensorModule.serve_axon",
        "serve_axon",
        {"netuid": 8, "ip": "2001:db8::7", "port": 8091, "protocol": 4, "version": 3},
    ),
    ("SubtensorModule.serve_axon", "reset_axon", {"netuid": 8}),
    (
        "SubtensorModule.serve_axon_tls",
        "serve_axon_tls",
        {"netuid": 8, "ip": "203.0.113.7", "port": 8443, "certificate": "0x01" + "ab" * 32},
    ),
    ("SubtensorModule.serve_prometheus", "serve_prometheus", {"netuid": 8, "ip": "203.0.113.7", "port": 9090}),
    (
        "SubtensorModule.set_service",
        "set_service",
        {"netuid": 8, "url": "https://miner.example/services.json", "hotkey_ss58": HOTKEY},
    ),
    ("SubtensorModule.set_service", "set_service", {"netuid": 8, "url": "", "hotkey_ss58": HOTKEY}),
    # ---- batch C: validating, starting a subnet, linking a hotkey, weights ----
    ("Staking.validate", "validate", {"commission": 5}),
    ("Staking.validate", "validate", {"commission": 0, "blocked": True}),
    ("Staking.validate", "validate", {"commission": 12.5}),
    ("SubtensorModule.start_call", "start_call", {"netuid": 8}),
    ("SubtensorModule.try_associate_hotkey", "associate_hotkey", {"hotkey_ss58": HOTKEY}),
    (
        "SubtensorModule.set_mechanism_weights",
        "set_weights",
        {"netuid": 8, "uids": [0, 1, 2], "weights": [0.5, 0.3, 0.2], "version_key": 7},
    ),
    # ---- batch D: identities (text fields, sent as text) and moving stake on one subnet ----
    (
        "SubtensorModule.set_identity",
        "set_identity",
        {
            "name": "Silt Validator",
            "url": "https://validator.example",
            "github_repo": "https://github.com/example/validator",
            "image": "",
            "discord": "silt-validator",
            "description": "Runs a validator on Silt. Écrit en UTF-8.",
            "additional": "",
        },
    ),
    # all digits, and text that looks like hex: both stay text (W7, batch D)
    ("SubtensorModule.set_identity", "set_identity", {"name": "12345", "description": "0x41"}),
    (
        "SubtensorModule.set_subnet_identity",
        "set_subnet_identity",
        {
            "netuid": 8,
            "subnet_name": "Orca",
            "github_repo": "https://github.com/example/orca",
            "subnet_contact": "team@orca.example",
            "subnet_url": "https://orca.example",
            "discord": "orca",
            "description": "A subnet on Silt.",
            "logo_url": "https://orca.example/logo.png",
            "additional": "",
        },
    ),
    (
        "SubtensorModule.move_stake",
        "move_stake",
        {
            "origin_hotkey_ss58": HOTKEY,
            "dest_hotkey_ss58": OTHER_HOTKEY,
            "netuid": 8,
            "amount_alpha": "0.25",
        },
    ),
    # ---- batch E: plain SILT transfers ----
    ("Balances.transfer_keep_alive", "transfer", {"dest_ss58": OTHER_HOTKEY, "amount_tao": "1.5"}),
    (
        "Balances.transfer_allow_death",
        "transfer",
        {"dest_ss58": OTHER_HOTKEY, "amount_tao": "0.000000001", "keep_alive": False},
    ),
    # ---- batch F1: channel commitments, plain (not timelocked) ----
    ("Commitments.set_commitment_to", "set_channel_commitment", {"netuid": 8, "hotkey_ss58": HOTKEY, "data": "hello silt", "max_burn_tao": "0.5"}),
    ("Commitments.set_commitment_to", "set_channel_commitment", {"netuid": 8, "hotkey_ss58": HOTKEY, "mechid": 1, "channel": 3, "data": "0x01ab"}),
    ("Commitments.set_commitment_to", "set_channel_commitment", {"netuid": 8, "hotkey_ss58": HOTKEY, "data": "01ab", "encoding": "hex"}),
    ("Commitments.set_commitment_to", "set_channel_commitment", {"netuid": 8, "hotkey_ss58": HOTKEY, "data": "x" * 200, "max_burn_tao": "2"}),
    ("Commitments.set_commitment_to", "set_channel_commitment", {"netuid": 8, "hotkey_ss58": HOTKEY, "data": ""}),
    # ---- batch F2: registering a hotkey on a subnet by burning SILT ----
    ("SubtensorModule.burned_register", "burned_register", {"netuid": 8, "hotkey_ss58": HOTKEY}),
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


async def main():
    out = []
    for name, op, fields in CASES:
        built = await build(op, fields).build(FakeSubstrate(), SIGNER)
        # an intent may return BuiltCall(call, extras); only the call is compared
        module, function, params = getattr(built, "call", built)
        if f"{module}.{function}" != name:
            raise SystemExit(f"{op} built {module}.{function}, not {name}")
        out.append(
            {
                "call": name,
                "siltcli": {"op": op, "fields": fields},
                "params": plain(params),
                "bytes": "0x" + codec.compose_call(module, function, params).data.hex(),
            }
        )
    commit = subprocess.run(
        ["git", "rev-parse", "HEAD"], capture_output=True, text=True, check=True
    ).stdout.strip()
    json.dump(
        {
            "specVersion": info["specVersion"],
            "genesis": info["genesis"],
            "siltcli": commit,
            "cases": out,
        },
        sys.stdout,
        indent=2,
    )
    print()


asyncio.run(main())
