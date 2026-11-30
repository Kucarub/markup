#!/usr/bin/env python3
"""生成 API Key 的 SHA-256 hash；不会把明文写入任何文件。"""
from __future__ import annotations

import argparse
import getpass
import hashlib


def main() -> None:
    parser = argparse.ArgumentParser(description="Generate an API key hash snippet")
    parser.add_argument("--api-key", help="明文 Key；不传则交互式输入，避免进入 shell 历史")
    parser.add_argument("--tenant", default="wechat-markup", help="租户名")
    args = parser.parse_args()

    api_key = args.api_key or getpass.getpass("API Key: ")
    if not api_key:
        raise SystemExit("API Key 不能为空")

    digest = hashlib.sha256(api_key.encode("utf-8")).hexdigest()
    print("把下面这一项加入 config/api_keys.yaml 的 keys 列表：")
    print("- tenant: " + args.tenant)
    print("  key_hash: sha256:" + digest)
    print("  scopes: [vision, image]")
    print("  allowed_models: [glm-4.6v, glm-image]")
    print("  rpm: 60")
    print("  daily_quota: 1000")
    print("  enabled: true")
    print("")
    print("明文 Key 只交给调用方保存；仓库中不要提交明文 Key。")


if __name__ == "__main__":
    main()
