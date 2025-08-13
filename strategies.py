import pandas as pd
import numpy as np

def sma(series, period):
    return series.rolling(window=period).mean()

def rsi(series, period=14):
    delta = series.diff()
    gain = (delta.where(delta>0,0)).rolling(period).mean()
    loss = (-delta.where(delta<0,0)).rolling(period).mean()
    rs = gain/(loss.replace(0,np.nan))
    return 100 - (100/(1+rs))

def signal_row(df, sma_fast=10, sma_slow=30, rsi_period=14, rsi_buy=50, rsi_sell=50):
    fast = sma(df['close'], sma_fast)
    slow = sma(df['close'], sma_slow)
    r = rsi(df['close'], rsi_period)
    latest = df.iloc[-1]

    signal = "HOLD"
    if fast.iloc[-1] > slow.iloc[-1] and r.iloc[-1] >= rsi_buy:
        signal = "BUY"
    elif fast.iloc[-1] < slow.iloc[-1] and r.iloc[-1] <= rsi_sell:
        signal = "SELL"
    return {"symbol": latest.get("symbol", "SYM"), "close": latest['close'], "signal": signal}
