"""Create a one-time bootstrap code outside the web and source directories."""
import os
import secrets
from pathlib import Path

directory = Path(__file__).resolve().parents[1] / "config"
directory.mkdir(mode=0o700, exist_ok=True)
path = directory / "admin-setup.properties"
try:
    fd = os.open(path, os.O_WRONLY | os.O_CREAT | os.O_EXCL, 0o600)
except FileExistsError:
    print("已有初始化文件，未覆盖。")
else:
    with os.fdopen(fd, "w") as output:
        output.write("indoorpath.admin.setup-code=" + secrets.token_urlsafe(32) + "\n")
    print("初始化码已写入 config/admin-setup.properties，仅在首次设置管理员时使用。")
