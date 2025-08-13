import time
import requests
from typing import List, Dict

# Public NEPSE API / data source
BASE_URL = "https://nepsealpha.com/api/v1"

class NepseAPI:
    def __init__(self, session: requests.Session | None = None):
        self.s = session or requests.Session()
        self.s.headers.update({"User-Agent": "nepse-signals-app/1.0"})

    def list_symbols(self) -> List[str]:
        """Fetch all tradable symbols from NEPSE"""
        url = f"{BASE_URL}/market-summary"
        r = self.s.get(url, timeout=20)
        r.raise_for_status()
        data = r.json()
        symbols = [item['symbol'] for item in data['data'] if 'symbol' in item]
        return symbols

    def get_ohlc(self, symbol: str, limit: int = 120) -> list[Dict]:
        """Fetch OHLC for a single symbol"""
        url = f"{BASE_URL}/historical/{symbol}?limit={limit}"
        r = self.s.get(url, timeout=20)
        r.raise_for_status()
        rows = r.json().get("data", [])
        out = []
        for row in rows:
            out.append({
                "date": row.get("date"),
                "open": float(row.get("open", 0)),
                "high": float(row.get("high", 0)),
                "low": float(row.get("low", 0)),
                "close": float(row.get("close", 0)),
                "volume": int(row.get("volume", 0)),
            })
        time.sleep(0.3)  # polite to API
        return out
