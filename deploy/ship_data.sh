#!/usr/bin/env bash
# Put new price data on the live site, with the data gate in front of it.
#
#   bash deploy/ship_data.sh                  gate -> package -> back up -> upload -> verify -> deploy -> save baseline
#   bash deploy/ship_data.sh --dry-run        gate and packaging only; uploads nothing
#   bash deploy/ship_data.sh --focus a,b      also print a detail card for these new/changed services
#
# The gate (D:\Starkwell\data_gate.py) must pass. If it fails, NOTHING is uploaded: fix the data,
# or - if a failure is reviewed and acceptable - waive it with a reason in
# D:\Starkwell\gate_exceptions.json. Warnings do not block, but read them.
set -uo pipefail

PIPE=${PIPE:-/d/Starkwell}
HOST=${HOST:-root@147.182.138.132}
KEY=${KEY:-$HOME/.ssh/starkwell_deploy}
OUT=${OUT:-/c/sw_tmp/deploy_out}
REMOTE=/root/starkwell/deploy/data
DRY=0; FOCUS=""
while [ $# -gt 0 ]; do
  case "$1" in
    --dry-run) DRY=1 ;;
    --focus)   FOCUS="--focus $2"; shift ;;
    *) echo "unknown option $1"; exit 2 ;;
  esac
  shift
done

echo "== 1/6 data gate"
python "$PIPE/data_gate.py" $FOCUS
if [ $? -ne 0 ]; then
  echo
  echo "DATA GATE FAILED - nothing was uploaded. Read the FAIL lines above."
  exit 1
fi

echo "== 2/6 packaging data"
powershell -File deploy/package_data.ps1 | tail -n 2 || { echo "packaging failed"; exit 3; }

if [ "$DRY" = 1 ]; then
  echo "DRY RUN: gate passed and data is packaged in deploy/data. Nothing uploaded."
  exit 0
fi

SSH="ssh -i $KEY -o ConnectTimeout=20"
SCP="scp -i $KEY"

echo "== 3/6 backing up the live data file on the server (kept as service_provider_prices.parquet.prev)"
$SSH "$HOST" "cp -p $REMOTE/serving/service_provider_prices.parquet /root/service_provider_prices.parquet.prev" \
  || { echo "backup failed - stopping"; exit 4; }

echo "== 4/6 uploading"
$SCP deploy/data/reference/{category_summary,facility_service_summary,hospital_dim,service_summary,shoppable_services,behavioral_places}.parquet \
     "$HOST:$REMOTE/reference/" || { echo "reference upload failed"; exit 5; }
$SCP deploy/data/serving/cash_by_service.parquet "$HOST:$REMOTE/serving/" || { echo "cash upload failed"; exit 5; }
# the big file goes up under a temporary name and is only swapped in once its checksum matches
$SCP deploy/data/serving/service_provider_prices.parquet "$HOST:$REMOTE/serving/service_provider_prices.parquet.new" \
  || { echo "serving upload failed"; exit 5; }
LOCAL_SUM=$(md5sum deploy/data/serving/service_provider_prices.parquet | cut -d' ' -f1)
REMOTE_SUM=$($SSH "$HOST" "md5sum $REMOTE/serving/service_provider_prices.parquet.new" | cut -d' ' -f1)
if [ "$LOCAL_SUM" != "$REMOTE_SUM" ]; then
  echo "CHECKSUM MISMATCH ($LOCAL_SUM vs $REMOTE_SUM) - not installing the uploaded file"; exit 6
fi
$SSH "$HOST" "mv $REMOTE/serving/service_provider_prices.parquet.new $REMOTE/serving/service_provider_prices.parquet" \
  || { echo "install failed"; exit 6; }
echo "checksum ok: $LOCAL_SUM"

echo "== 5/6 building and swapping the live container"
mkdir -p "$OUT"
OUT="$OUT" bash deploy/deploy.sh | tee "$OUT/ship_data_deploy.txt" | tail -n 6
if ! tail -n 1 "$OUT/ship_data_deploy.txt" | grep -q "SWAP EXIT CODE: 0"; then
  echo "DEPLOY DID NOT FINISH CLEANLY - see above. The data file is already on the server; the live site may still be on the old image."
  exit 7
fi

echo "== 6/6 checking the live site"
LIVE=$(curl -s -m 20 https://starkwellhealth.com/api/health)
echo "$LIVE"
PIPE_WIN=$(cygpath -m "$PIPE")   # python on Windows does not understand /d/... paths
WANT=$(python -c "import duckdb;print(duckdb.sql(\"select count(*) from read_parquet('$PIPE_WIN/data/serving/service_provider_prices.parquet')\").fetchone()[0])")
if ! [[ "$WANT" =~ ^[0-9]+$ ]]; then
  echo "could not read the expected row count from the gated data ('$WANT') - not marking this as verified"; exit 8
fi
case "$LIVE" in
  *"\"n\":$WANT,"*) echo "live row count matches the gated data ($WANT)"
                    python "$PIPE_WIN/data_gate.py" --save-baseline ;;
  *) echo "LIVE ROW COUNT DOES NOT MATCH THE GATED DATA ($WANT) - check the site; roll back with: IMAGE=starkwell:rollback-<ts> bash deploy/swap.sh"; exit 7 ;;
esac
echo "done"
