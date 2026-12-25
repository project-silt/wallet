// SPDX-License-Identifier: GPL-3.0-or-later
// The shapes W7 reviewed for the calls a site may ask for (4.5.0, W45-2; callShape.ts). Read from
// Silt mainnet at spec 508 (genesis 0xfc468354…7ff2) on Dec 20, 2026; testnet spec 504
// gives the same shapes. On mainnet a site's call is signed only while the chain's shape for it is
// listed here; after an upgrade that changes it, the call is refused until a new shape is reviewed
// and added. Each new call adds its line in its own W7-reviewed change.

/** Silt mainnet's genesis: pinned even in a wallet that hasn't stored it yet (W7 W45-4). */
export const MAINNET_GENESIS = "0xfc468354dc4680cb4ecac348c5dadda3c8c133d4972b614541efe25a02127ff2"

export const REVIEWED_SPEC = 508

export const REVIEWED_SHAPES: Readonly<Record<string, readonly string[]>> = {
  "OrderBook.place_offer": ["0xe305f5c9d7d09c37b47d84166a798d6ac26ce4015a6d828a276dfcbb1f100356"],
  "OrderBook.update_offer": ["0xc1666a7fbdd4ff0510282450c629856b1f006efef55747137532b65fff58935f"],
  "OrderBook.cancel_offer": ["0xcf9958317bdfd308382baeae715071d131a6d8e1eddea1f073582f47765c63aa"],
  "Staking.bond": ["0xc652afe490718fea382177ef091ca9e62ee6becfa464353be17a7a2ec40f6c2c"],
  "Staking.bond_extra": ["0x65ca81605a61e78e75147c74428d28c20ebb9db1556dcf03f5c1375ac9d85062"],
  "Staking.nominate": ["0x392b7a71a8b67f5bae82f03e0b4fb91f667832adf60a86327c57739d5667c002"],
  "Staking.unbond": ["0x264a7b8bda5b538d662aa98ca1ef9a140f0bb405cd8340284efe651127b3dc76"],
  "Staking.withdraw_unbonded": [
    "0x6a5d4d1256a762f8cee23a238e06582017b75421538510a204156667c71adad1",
  ],
  "Staking.chill": ["0x780f3a5d6807ddafbefdea2d4323454216afc7685fc21b3741b161fb6b81a2bb"],
  "Staking.set_payee": ["0x4374081704926a55014f59e48daa2d5bec51bdc4a91ba054257d91a6b7bd0a36"],
  "Staking.payout_stakers": ["0x3e72768e4bb87dc8b048eeb8bb8560e32db82cf66ec95b546f2e55c21314a42a"],
  "SubtensorModule.stake_alpha": [
    "0x099e3372ad56ce834d336895d0cb57db61477b9a67364e43543f19d887f33a27",
  ],
  "SubtensorModule.unstake_alpha": [
    "0x3c0a732a4feaf154c61bef1691c2f47f9a06271572fcad97c5275e500283c1af",
  ],
  "SubtensorModule.register_network": [
    "0x64d24f87c3f52802ad6e20e77906b6dc3f9c7a0813098f24ae98ac665ca6e484",
  ], // 4.5.0 tier 1, batch A (W7-reviewed with its vectors, tier1-vectors-508.json)
  "SubtensorModule.set_reject_staking_hotkey_growth": [
    "0x7a488164b9d1141a8ba6ede82853667f9ce04aa002451ed7c77e4b52da373232",
  ],
  "SubtensorModule.set_reject_locked_alpha": [
    "0x97a611f6b31ad9a7303c25b1451fda62aa62fd186993c4e444b7b48218fc43af",
  ],
  "SubtensorModule.clear_coldkey_swap_announcement": [
    "0x5927525e4cda9a0d0c12955e0a4646aa6992d6ee3b04adaf7f4d1e974062749c",
  ],
  "SubtensorModule.release_own_coldkey_swap_destination_reservation": [
    "0x2aa8ee1b67dabfbd3d92dc0c569eb8502305cda2bfbf506368b19ae6440c9931",
  ],
  // 4.5.0 tier 1, batch B
  "SubtensorModule.serve_axon": [
    "0xb0bd65df615b37f5d5e3cbe9c192fa2317315992a4c0ee43e3a8493cb3403fed",
  ],
  "SubtensorModule.serve_axon_tls": [
    "0x45f73249ab44fdaf3d9ecf55a5ff4923f50228ee46a7b004beb8a2dcdb1df650",
  ],
  "SubtensorModule.serve_prometheus": [
    "0x3de9bbe8232aae642fa29c86deb87fcf67d5b4c0982fc05de2745bc4589bda60",
  ],
  "SubtensorModule.set_service": [
    "0x1b169be62704ec516ce14af858ac6f5f6121d46bd0c4711344fa6da83775888a",
  ],
  // 4.5.0 tier 1, batch C
  "Staking.validate": ["0x81c8ecaeab71e3aec695117ec55e6c89e877d1f2f1bb73887654206c1f9643c4"],
  "SubtensorModule.start_call": [
    "0x9077bb2517fbf60881d0ce036ac7d7a2b24ca48319f7af900eb60110ff6730e7",
  ],
  "SubtensorModule.try_associate_hotkey": [
    "0x0b3cfdad8012b70658e44e606c49ab2d23230c7697bc00075b2922cd6798adaf",
  ],
  "SubtensorModule.set_mechanism_weights": [
    "0xed3152ee0992a55dce19a9a8b6e90bbf18ce14c4667e824125ff4d2684bf649a",
  ],
  // 4.5.0 tier 1, batch D
  "SubtensorModule.set_identity": [
    "0x3dac3c0b49bf053d803e7a6733d520d66c74ac17a47f1be1efd5e2cd30b0d9be",
  ],
  "SubtensorModule.set_subnet_identity": [
    "0x745dc092b138cff41184fc88ebf843c08f523704004187b80159c1fce4bd09f1",
  ],
  "SubtensorModule.move_stake": [
    "0x8a8a5a999c7be1bc4bce8417b389ada87994c3d81a6d769aaaedde6aec945f10",
  ],
  // 4.5.0 tier 1, batch E
  "Balances.transfer_keep_alive": [
    "0xd5cfe841c203fabe5a3f0a663bfe884701e0ce786ae3228a4deedcacaefbde53",
  ],
  "Balances.transfer_allow_death": [
    "0x8a2cdf0da9fa1d78ce588c15cb66f9c738c776572421680a1e21a3972eb66e04",
  ],
  // 4.5.0 tier 1, batch F1
  "Commitments.set_commitment_to": [
    "0xbfe50df117b592929c3228a717507b8aa7fb779def879b8d0d8463752c09eb2e",
  ],
  // 4.5.0 tier 1, batch F2
  "SubtensorModule.burned_register": [
    "0x58a4faa16225e8b01c3e06046c2de8c73909ac4a04631abc3a1be50e594cc544",
  ],
}
