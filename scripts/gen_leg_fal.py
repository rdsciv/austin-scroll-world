#!/usr/bin/env python3
"""
Generate one Architecture-A camera leg via fal.ai Kling image-to-video.

Usage:
  export FAL_KEY=...
  python3 scripts/gen_leg_fal.py \
    --start work/still_farm.png \
    --prompt-file work/dive_farm.txt \
    --out work/dive_farm.mp4 \
    --duration 10

  # later legs:
  python3 scripts/gen_leg_fal.py \
    --start work/last_farm.png \
    --prompt-file work/dive_kitchen.txt \
    --out work/dive_kitchen.mp4

Requires: pip install fal-client  (or uses HTTP fallback with urllib)
Model default is a widely available Kling I2V path — override with --model if fal renames it.
Check https://fal.ai/models for current IDs.
"""
from __future__ import annotations

import argparse
import base64
import json
import mimetypes
import os
import sys
import time
import urllib.error
import urllib.request
from pathlib import Path


DEFAULT_MODEL = "fal-ai/kling-video/v2.1/standard/image-to-video"


def file_to_data_uri(path: Path) -> str:
    mime = mimetypes.guess_type(path.name)[0] or "image/png"
    data = base64.b64encode(path.read_bytes()).decode("ascii")
    return f"data:{mime};base64,{data}"


def fal_run(model: str, payload: dict, key: str, timeout_s: int = 1200) -> dict:
    """Queue + poll fal queue API (works without fal-client package)."""
    base = f"https://queue.fal.run/{model}"
    headers = {
        "Authorization": f"Key {key}",
        "Content-Type": "application/json",
    }
    req = urllib.request.Request(
        base,
        data=json.dumps(payload).encode(),
        headers=headers,
        method="POST",
    )
    with urllib.request.urlopen(req, timeout=120) as resp:
        job = json.loads(resp.read().decode())

    # Some endpoints return result immediately
    if "video" in job or "video_url" in job:
        return job

    status_url = job.get("status_url")
    response_url = job.get("response_url")
    request_id = job.get("request_id")
    if not status_url and request_id:
        status_url = f"https://queue.fal.run/{model}/requests/{request_id}/status"
        response_url = f"https://queue.fal.run/{model}/requests/{request_id}"

    if not status_url:
        return job

    deadline = time.time() + timeout_s
    while time.time() < deadline:
        sreq = urllib.request.Request(status_url, headers={"Authorization": f"Key {key}"})
        with urllib.request.urlopen(sreq, timeout=60) as resp:
            status = json.loads(resp.read().decode())
        st = status.get("status") or status.get("detail")
        print(f"  status: {st}", flush=True)
        if st in ("COMPLETED", "OK", "completed"):
            rreq = urllib.request.Request(
                response_url or status_url.replace("/status", ""),
                headers={"Authorization": f"Key {key}"},
            )
            with urllib.request.urlopen(rreq, timeout=120) as resp:
                return json.loads(resp.read().decode())
        if st in ("FAILED", "ERROR", "failed"):
            raise RuntimeError(f"fal job failed: {json.dumps(status)[:500]}")
        time.sleep(8)

    raise TimeoutError(f"fal job timed out after {timeout_s}s")


def download(url: str, dest: Path) -> None:
    dest.parent.mkdir(parents=True, exist_ok=True)
    urllib.request.urlretrieve(url, dest)


def extract_video_url(result: dict) -> str:
    if isinstance(result.get("video"), dict) and result["video"].get("url"):
        return result["video"]["url"]
    if result.get("video_url"):
        return result["video_url"]
    if isinstance(result.get("video"), str):
        return result["video"]
    # nested
    for key in ("output", "data", "response"):
        if isinstance(result.get(key), dict):
            try:
                return extract_video_url(result[key])
            except KeyError:
                pass
    raise KeyError(f"no video url in result keys={list(result.keys())}")


def main() -> int:
    ap = argparse.ArgumentParser()
    ap.add_argument("--start", required=True, type=Path, help="start frame PNG/JPG")
    ap.add_argument("--prompt-file", required=True, type=Path)
    ap.add_argument("--out", required=True, type=Path)
    ap.add_argument("--duration", default="10", help="seconds as string if API wants string")
    ap.add_argument("--aspect-ratio", default="16:9")
    ap.add_argument("--model", default=os.environ.get("FAL_I2V_MODEL", DEFAULT_MODEL))
    ap.add_argument("--end", type=Path, default=None, help="optional end frame (Pro models)")
    args = ap.parse_args()

    key = os.environ.get("FAL_KEY") or os.environ.get("FAL_API_KEY")
    if not key:
        print("Set FAL_KEY (https://fal.ai/dashboard/keys)", file=sys.stderr)
        return 2

    if not args.start.is_file():
        print(f"missing start image: {args.start}", file=sys.stderr)
        return 2
    if not args.prompt_file.is_file():
        print(f"missing prompt: {args.prompt_file}", file=sys.stderr)
        return 2

    prompt = args.prompt_file.read_text().strip()
    image_url = file_to_data_uri(args.start)

    # Payload fields vary slightly by model; these work for Kling I2V family on fal.
    payload = {
        "prompt": prompt,
        "image_url": image_url,
        "duration": str(args.duration),
        "aspect_ratio": args.aspect_ratio,
    }
    if args.end and args.end.is_file():
        payload["tail_image_url"] = file_to_data_uri(args.end)
        # some models use end_image_url
        payload["end_image_url"] = payload["tail_image_url"]

    print(f"model={args.model}")
    print(f"start={args.start} → {args.out}")
    try:
        result = fal_run(args.model, payload, key)
    except urllib.error.HTTPError as e:
        body = e.read().decode(errors="replace")[:800]
        print(f"HTTP {e.code}: {body}", file=sys.stderr)
        print(
            "\nTip: open https://fal.ai/models and set FAL_I2V_MODEL to a current "
            "image-to-video id (Kling / WAN / MiniMax).",
            file=sys.stderr,
        )
        return 1

    url = extract_video_url(result)
    download(url, args.out)
    print(f"ok {args.out} ({args.out.stat().st_size // 1024} KB)")
    return 0


if __name__ == "__main__":
    sys.exit(main())
