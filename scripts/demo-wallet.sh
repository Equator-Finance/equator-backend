#!/usr/bin/env bash
# Creates a funded testnet wallet for the Equator demo: XLM from friendbot,
# a trustline to the demo USDC asset, and a minted USDC balance.
# Import the printed secret key into Freighter (set to Testnet) to use it.
#
# Usage: scripts/demo-wallet.sh <name> [usdc_amount]
# Requires: stellar CLI, and the `equator-usdc-issuer` key (held by the deployer).
set -euo pipefail

NAME="${1:?usage: $0 <name> [usdc_amount]}"
AMOUNT="${2:-100000}"
NET=testnet
ISSUER_KEY=equator-usdc-issuer
USDC_SAC=CCVUM2UDSMOFTA3NQC5G4MO7IHPRVBLSQMHENXFBWN7AVE3VVI437CAV

ISSUER=$(stellar keys address "$ISSUER_KEY")
stellar keys generate "$NAME" --network "$NET" --fund >/dev/null
ADDR=$(stellar keys address "$NAME")

stellar tx new change-trust --source "$NAME" --line "USDC:$ISSUER" --network "$NET" >/dev/null
# SAC amounts use 7 decimals.
stellar contract invoke --id "$USDC_SAC" --source "$ISSUER_KEY" --network "$NET" -- \
  mint --to "$ADDR" --amount "$((AMOUNT * 10000000))" >/dev/null

echo "Wallet:  $ADDR"
echo "Secret:  $(stellar keys show "$NAME")"
echo "Balance: $AMOUNT USDC (demo asset USDC:$ISSUER)"
