import json
import pandas as pd
from pathlib import Path
from datetime import datetime, timezone
from data_sources import NepseAPI

# --- Configurable parameters ---
SMA_FAST = 10
SMA_SLOW = 30
RSI_PERIOD = 14
RSI_BUY = 50
RSI_SELL = 50

# --- Paths ---
SITE = Path("site")
OUTPUT = SITE / "signals.json"
DATADIR = SITE / "data"
DATADIR.mkdir(parents=True, exist_ok=True)

# --- Load watchlist ---
watchlist_path = Path("watchlist.txt")
if watchlist_path.exists():
    symbols = [s.strip().upper() for s in watchlist_path.read_text().splitlines() if s.strip()]
else:
    symbols = NepseAPI().list_symbols()

api = NepseAPI()
results = []

# --- Helper functions ---
def sma(series: pd.Series, period: int) -> pd.Series:
    return series.rolling(window=period, min_periods=period).mean()

def rsi(series: pd.Series, period: int = 14) -> pd.Series:
    delta = series.diff()
    gain = (delta.where(delta > 0, 0)).rolling(period).mean()
    loss = (-delta.where(delta < 0, 0)).rolling(period).mean()
    rs = gain / (loss.replace(0, pd.NA))
    out = 100 - (100 / (1 + rs))
    return out.fillna(50)

def signal_row(df: pd.DataFrame) -> dict:
    close = df["close"]
    fast = sma(close, SMA_FAST)
    slow = sma(close, SMA_SLOW)
    r = rsi(close, RSI_PERIOD)

    latest = df.iloc[-1]
    fast_v = float(fast.iloc[-1]) if pd.notna(fast.iloc[-1]) else None
    slow_v = float(slow.iloc[-1]) if pd.notna(slow.iloc[-1]) else None
    rsi_v = float(r.iloc[-1]) if pd.notna(r.iloc[-1]) else None

    sig = "HOLD"
    if fast_v and slow_v and rsi_v:
        if fast_v > slow_v and rsi_v >= RSI_BUY:
            sig = "BUY"
        elif fast_v < slow_v and rsi_v <= RSI_SELL:
            sig = "SELL"

    return {
        "close": float(latest["close"]),
        f"sma{SMA_FAST}": fast_v,
        f"sma{SMA_SLOW}": slow_v,
        f"rsi{RSI_PERIOD}": rsi_v,
        "signal": sig,
        "date": str(latest["date"]),
    }

# --- Generate signals ---
for sym in symbols:
    try:
        bars = api.get_ohlc(sym, limit=120)
        if len(bars) < 35:
            continue
        df = pd.DataFrame(bars).sort_values("date")

        # Write raw OHLC for client-side
        (DATADIR / f"{sym}.json").write_text(json.dumps(bars, indent=2))

        row = signal_row(df)
        row.update({"symbol": sym})
        results.append(row)
    except Exception as e:
        results.append({"symbol": sym, "error": str(e)})

# --- Save signals ---
payload = {
    "updated_at": datetime.now(timezone.utc).isoformat(),
    "results": sorted(results, key=lambda x: x.get("symbol", ""))
}
OUTPUT.write_text(json.dumps(payload, indent=2))
print(f"Generated {len(results)} signals. Saved to {OUTPUT}")
