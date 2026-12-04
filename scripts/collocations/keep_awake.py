"""Keep Windows from idle-sleeping while any parse.py process is running, then exit.
Usage: scripts/collocations/.venv/Scripts/python scripts/collocations/keep_awake.py"""

import ctypes
import subprocess
import time

ES_CONTINUOUS, ES_SYSTEM_REQUIRED = 0x80000000, 0x00000001


def parse_running():
    out = subprocess.run(
        ['powershell', '-NoProfile', '-Command',
         "(Get-CimInstance Win32_Process -Filter \"Name='python.exe'\" | "
         "Where-Object { $_.CommandLine -match 'parse\\.py' }).Count"],
        capture_output=True, text=True).stdout.strip()
    return out.isdigit() and int(out) > 0


ctypes.windll.kernel32.SetThreadExecutionState(ES_CONTINUOUS | ES_SYSTEM_REQUIRED)
while parse_running():
    time.sleep(60)
ctypes.windll.kernel32.SetThreadExecutionState(ES_CONTINUOUS)
