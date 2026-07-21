#!/bin/bash
ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
export WORK="$ROOT/work"
export ASSETS="$ROOT/assets"
export SITE="$ROOT/site"
export NAMES="lake tacos bbq soco music bats skyline"
mkdir -p "$WORK" "$ASSETS/vid" "$SITE"
export ENC_CRF=18
export ENC_GOP=8
export ENC_PRESET=slow
export MOBILE_CRF=23
export MOBILE_GOP=4
export MOBILE_HEIGHT=720
echo "ROOT=$ROOT NAMES=$NAMES"
