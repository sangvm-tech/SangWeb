"""Capability probes. No user text or files, no model generation or write calls."""

from .core import *
import urllib.request, urllib.error, shutil
from .agent import NoRedirect, BASE, MODEL
from urllib.parse import urlsplit

PROBES = {
    "OpenAI": ("OPENAI_API_KEY", "https://api.openai.com/v1/models"),
    "Gemini": ("GEMINI_API_KEY", "https://generativelanguage.googleapis.com/v1beta/models"),
    "Claude": ("CLAUDE_API_KEY", "https://api.anthropic.com/v1/models"),
    "Drive": ("GOOGLE_DRIVE_TOKEN", "https://www.googleapis.com/drive/v3/about?fields=kind"),
    "Calendar": (
        "GOOGLE_CALENDAR_TOKEN",
        "https://www.googleapis.com/calendar/v3/users/me/calendarList?maxResults=1&fields=kind",
    ),
    "Gmail": (
        "GOOGLE_GMAIL_TOKEN",
        "https://gmail.googleapis.com/gmail/v1/users/me/profile?fields=messagesTotal",
    ),
    "Notion": ("NOTION_TOKEN", "https://api.notion.com/v1/users/me"),
    "Figma": ("FIGMA_TOKEN", "https://api.figma.com/v1/me"),
    "YouTube": (
        "YOUTUBE_TOKEN",
        "https://www.googleapis.com/youtube/v3/channels?mine=true&part=id&maxResults=1",
    ),
    "Meta Graph": ("META_TOKEN", "https://graph.facebook.com/me?fields=id"),
    "TikTok": ("TIKTOK_TOKEN", "https://open.tiktokapis.com/v2/user/info/?fields=open_id"),
    "Canva": ("CANVA_TOKEN", "https://api.canva.com/rest/v1/users/me"),
}


def probe(name):
    local = name == "Qwen3-4B"
    if local:
        if (
            urlsplit(BASE).hostname not in ("127.0.0.1", "localhost", "::1")
            or urlsplit(BASE).scheme != "http"
        ):
            return "Địa chỉ AI ngoài phạm vi"
        headers = {}
        url = BASE + "/models"
    else:
        key, url = PROBES[name]
        token = os.getenv(key)
        if not token:
            return "Thiếu " + key
        if name not in os.getenv("SANG_ALLOWED_PROBES", "").split(","):
            return "Cần cấp quyền kiểm tra tại máy chủ"
        headers = {"Authorization": "Bearer " + token}
        if name == "Claude":
            headers = {"x-api-key": token, "anthropic-version": "2023-06-01"}
        if name == "Gemini":
            headers = {"x-goog-api-key": token}
        if name == "Figma":
            headers = {"X-Figma-Token": token}
        if name == "Notion":
            headers["Notion-Version"] = "2022-06-28"
    try:
        req = urllib.request.Request(url, headers=headers)
        opener = urllib.request.build_opener(urllib.request.ProxyHandler({}), NoRedirect())
        with opener.open(req, timeout=4) as r:
            v = json.loads(r.read(2**20))
        if local:
            return (
                "Đã kết nối · " + MODEL if any(x["id"] == MODEL for x in v["data"]) else "Chưa nạp mô hình"
            )
        if v.get("error") and v["error"].get("code") != "ok":
            return "Dịch vụ báo lỗi"
        return "Xác thực được · chỉ kiểm tra quyền đọc"
    except urllib.error.HTTPError as e:
        return "Cần cấp quyền" if e.code in (401, 403) else "Lỗi HTTP " + str(e.code)
    except Exception:
        return "Mất kết nối hoặc sai phản hồi"
