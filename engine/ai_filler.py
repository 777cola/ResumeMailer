"""AI API 调用 — DeepSeek / GLM / MIMO / ChatGPT / Claude / Kimi / 通义"""
import base64
import json
import re
import time
from pathlib import Path
from typing import Optional

import httpx

from config import AI_PRESETS, ai_base_url, ai_needs_api_key


def _auth_headers(api_key: str, provider: str = "") -> dict:
    headers = {"Content-Type": "application/json"}
    token = (api_key or "").strip()
    if not token and not ai_needs_api_key(provider):
        token = "ollama"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    return headers


def _openai_chat(base_url: str, api_key: str, model: str, messages: list,
                 timeout: int = 90, provider: str = "") -> str:
    """OpenAI 兼容接口（DeepSeek / GLM / MIMO / ChatGPT / Kimi / 通义 / Ollama）"""
    url = f"{base_url.rstrip('/')}/chat/completions"
    headers = _auth_headers(api_key, provider)
    payload = {"model": model, "messages": messages, "temperature": 0.3}
    resp = httpx.post(url, headers=headers, json=payload, timeout=timeout)
    if resp.status_code >= 400:
        raise RuntimeError(_friendly_http_error(resp))
    return resp.json()["choices"][0]["message"]["content"]


def _claude_chat(api_key: str, model: str, messages: list, timeout: int = 90) -> str:
    url = "https://api.anthropic.com/v1/messages"
    headers = {"x-api-key": api_key, "anthropic-version": "2023-06-01",
               "Content-Type": "application/json"}
    system_msg, msgs = None, []
    for m in messages:
        if m["role"] == "system":
            system_msg = m["content"]
        elif m["role"] in ("user", "assistant"):
            msgs.append({"role": m["role"], "content": m["content"]})
    payload = {"model": model, "max_tokens": 4096, "messages": msgs}
    if system_msg:
        payload["system"] = system_msg
    resp = httpx.post(url, headers=headers, json=payload, timeout=timeout)
    if resp.status_code >= 400:
        raise RuntimeError(_friendly_http_error(resp))
    return resp.json()["content"][0]["text"]


def _friendly_http_error(resp) -> str:
    """把 401/404/429 翻译成人话，别让用户对着 JSON 猜"""
    hint = {
        401: "API Key 无效或已过期",
        403: "该 Key 没有调用权限",
        404: "模型名不存在，检查一下拼写",
        429: "调用太频繁或余额不足",
    }.get(resp.status_code, "")
    body = resp.text[:200].replace("\n", " ")
    return f"AI 接口返回 {resp.status_code}{('：' + hint) if hint else ''}（{body}）"


def ai_chat(provider: str, api_key: str, model: str, messages: list,
            timeout: int = 90, base_url: str = "") -> str:
    if provider not in AI_PRESETS:
        raise ValueError(f"不支持的 AI 提供商: {provider}")
    if provider == "Claude":
        return _claude_chat(api_key, model, messages, timeout)
    base = ai_base_url(provider, base_url)
    if not base:
        raise ValueError("「自定义」需要填写 Base URL（形如 https://xxx/v1）")
    return _openai_chat(base, api_key, model, messages, timeout, provider=provider)


def ai_test(provider: str, api_key: str, model: str, base_url: str = "") -> dict:
    """用一句话验证 Key 能不能用，返回耗时"""
    started = time.time()
    reply = ai_chat(provider, api_key, model,
                    [{"role": "user", "content": "只回复两个字母：ok"}],
                    timeout=30, base_url=base_url)
    return {"reply": (reply or "").strip()[:40],
            "latency_ms": int((time.time() - started) * 1000)}


def _extract_json(content: str):
    """模型爱在 JSON 外面包一层 ``` 或客套话，这里剥掉"""
    text = (content or "").strip()
    text = re.sub(r"^```[a-zA-Z]*\s*", "", text)
    text = re.sub(r"\s*```$", "", text).strip()
    try:
        return json.loads(text)
    except json.JSONDecodeError:
        pass
    # 退一步：找第一个 [ ... ] 或 { ... }
    for opener, closer in (("[", "]"), ("{", "}")):
        start, end = text.find(opener), text.rfind(closer)
        if start != -1 and end > start:
            try:
                return json.loads(text[start:end + 1])
            except json.JSONDecodeError:
                continue
    raise ValueError(f"AI 返回的内容无法解析为 JSON：\n{text[:500]}")


EXTRACT_SYSTEM = """你是求职投递助手。从用户提供的文本中提取收件人信息，返回 JSON 数组。
每条记录：
{"company": "公司名", "email": "邮箱", "subject": "邮件主题", "vars": {"岗位": "…", "HR": "…"}}
规则：
- 只提取文本里真实出现的信息，不要编造邮箱；找不到邮箱就留空字符串
- company 必填，取公司/单位名称
- subject 如果文本里没有，就留空
- vars 放其它有用的字段（岗位、城市、HR 姓名、渠道等），没有就省略
只返回 JSON 数组，不要任何说明文字。"""


def _normalize_rows(data) -> list:
    if isinstance(data, dict):
        data = [data]
    if not isinstance(data, list):
        raise ValueError("AI 没有返回数组")
    out = []
    for item in data:
        if not isinstance(item, dict):
            continue
        vars_ = item.get("vars")
        if not isinstance(vars_, dict):
            vars_ = {}
        for k in ("岗位", "职位", "position", "城市", "HR"):
            if item.get(k):
                vars_[k] = item[k]
        out.append({
            "company": str(item.get("company", "")).strip(),
            "email": str(item.get("email", "")).strip(),
            "subject": str(item.get("subject", "")).strip(),
            "vars": {str(k): str(v) for k, v in vars_.items() if v},
            "note": str(item.get("note", "") or "").strip(),
        })
    return out


def ai_fill_template(provider: str, api_key: str, model: str, user_input: str,
                     base_url: str = "") -> list:
    """从粘贴的乱七八糟文本里提取收件人；额外字段（岗位/城市/HR）进 vars"""
    content = ai_chat(provider, api_key, model, [
        {"role": "system", "content": EXTRACT_SYSTEM},
        {"role": "user", "content": f"从下面内容中提取收件人：\n\n{user_input}"},
    ], base_url=base_url)
    return _normalize_rows(_extract_json(content))


def ai_extract_images(provider: str, api_key: str, model: str,
                      images: list, hint: str = "", base_url: str = "") -> list:
    """从截图/照片里提取收件人。images: [(bytes, mime)]"""
    if not images:
        raise ValueError("没有图片")
    if provider not in AI_PRESETS:
        raise ValueError(f"不支持的 AI 提供商: {provider}")
    base = ai_base_url(provider, base_url)
    text = EXTRACT_SYSTEM + (f"\n补充说明：{hint}" if hint else "")

    if provider == "Claude":
        content = [{"type": "text", "text": text}]
        for data, mime in images:
            content.append({"type": "image",
                            "source": {"type": "base64",
                                       "media_type": mime or "image/png",
                                       "data": base64.b64encode(data).decode()}})
        resp = httpx.post("https://api.anthropic.com/v1/messages",
                          headers={"x-api-key": api_key,
                                   "anthropic-version": "2023-06-01",
                                   "Content-Type": "application/json"},
                          json={"model": model, "max_tokens": 4096,
                                "messages": [{"role": "user", "content": content}]},
                          timeout=180)
        if resp.status_code >= 400:
            raise RuntimeError(_friendly_http_error(resp))
        raw = resp.json()["content"][0]["text"]
    else:
        content = [{"type": "text", "text": text}]
        for data, mime in images:
            content.append({"type": "image_url",
                            "image_url": {"url": f"data:{mime or 'image/png'};base64,"
                                                 f"{base64.b64encode(data).decode()}"}})
        if not base:
            raise ValueError("「自定义」需要填写 Base URL")
        resp = httpx.post(f"{base}/chat/completions",
                          headers=_auth_headers(api_key, provider),
                          json={"model": model, "temperature": 0.2,
                                "messages": [{"role": "user", "content": content}]},
                          timeout=180)
        if resp.status_code >= 400:
            raise RuntimeError(_friendly_http_error(resp))
        raw = resp.json()["choices"][0]["message"]["content"]

    return _normalize_rows(_extract_json(raw))


def _normalize_turns(history: list) -> list:
    """合并连续相同角色消息，避免严格交替校验的接口（Claude / 部分兼容网关）报错"""
    merged = []
    for m in history or []:
        role = m.get("role")
        content = str(m.get("content") or "").strip()
        if role not in ("user", "assistant") or not content:
            continue
        if merged and merged[-1]["role"] == role:
            merged[-1]["content"] += "\n\n" + content
        else:
            merged.append({"role": role, "content": content})
    return merged


def _body_system_prompt(current_body: str = "", user: Optional[dict] = None) -> str:
    user = user or {}
    facts = "、".join(f"{k}：{v}" for k, v in user.items() if v) or "（用户未填写）"
    system_prompt = load_soul("body", "你是求职邮件写作助手，帮中国学生写中文投递邮件正文。")
    system_prompt += f"""

## 本次可用的用户信息
{facts}"""
    if (current_body or "").strip():
        system_prompt += f"""

## 当前编辑器里的正文
{current_body.strip()}"""
    system_prompt += """

## 输出
直接输出正文纯文本。保留 {姓名} {学校} {公司名} {岗位} 这类占位符，程序会按每家公司替换。"""
    return system_prompt


def ai_generate_body(provider: str, api_key: str, model: str, instruction: str,
                     current_body: str = "", user: Optional[dict] = None,
                     base_url: str = "") -> str:
    """改写/生成求职邮件正文。带上当前正文和个人信息，避免模型瞎编"""
    system_prompt = _body_system_prompt(current_body=current_body, user=user)
    messages = [
        {"role": "system", "content": system_prompt},
        {"role": "user", "content": f"按以下要求修改：{instruction}" if (current_body or "").strip() else instruction},
    ]
    return ai_chat(provider, api_key, model, messages, base_url=base_url).strip()


def ai_body_chat(provider: str, api_key: str, model: str, history: list,
                 current_body: str = "", user: Optional[dict] = None,
                 base_url: str = "") -> str:
    """多轮正文改写对话：严格使用 prompts/body_soul.md 并规范化角色交替"""
    turns = _normalize_turns(history)
    if not turns:
        raise ValueError("消息不能为空")
    system_prompt = _body_system_prompt(current_body=current_body, user=user)
    messages = [{"role": "system", "content": system_prompt}] + turns
    return ai_chat(provider, api_key, model, messages, base_url=base_url).strip()


def get_available_providers() -> list:
    return [{"name": name, "models": info["models"], "base_url": info["base_url"],
             "docs": info.get("docs", ""), "vision": info.get("vision", []),
             "needs_key": ai_needs_api_key(name)}
            for name, info in AI_PRESETS.items()]


# ── SOUL：AI 的角色设定（prompts/*.md，用户可在仓库里直接改） ──

def _base_dir() -> Path:
    """源码运行取项目根；PyInstaller 打包后取 _MEIPASS（prompts 在那里）"""
    import sys
    meipass = getattr(sys, "_MEIPASS", "")
    return Path(meipass) if meipass else Path(__file__).resolve().parent.parent


SOUL_DIR = _base_dir() / "prompts"


def load_soul(name: str, fallback: str = "") -> str:
    """读取 prompts/<name>_soul.md；打包后从 _MEIPASS/prompts 读"""
    path = SOUL_DIR / f"{name}_soul.md"
    try:
        return path.read_text(encoding="utf-8").strip()
    except OSError:
        return fallback


def ai_extract_files(provider: str, api_key: str, model: str, blocks: list,
                     hint: str = "", base_url: str = "") -> list:
    """从任意材料里提取收件人。

    blocks: [{"kind": "text", "name": "招聘.pdf", "text": "..."},
             {"kind": "image", "name": "截图.png", "data_url": "data:image/png;base64,..."}]
    """
    if not blocks:
        raise ValueError("没有可读取的内容")
    if provider not in AI_PRESETS:
        raise ValueError(f"不支持的 AI 提供商: {provider}")

    system = load_soul("recipient", EXTRACT_SYSTEM)
    if hint.strip():
        system += f"\n\n## 本次材料的补充说明\n{hint.strip()}"

    text_parts = []
    images = []
    for b in blocks:
        if b.get("kind") == "image":
            images.append(b)
        else:
            body = (b.get("text") or "").strip()
            if body:
                text_parts.append(f"【文件：{b.get('name', '材料')}】\n{body}")
    if not text_parts and not images:
        raise ValueError("这些文件里没有可读的文字或图片")

    lead = "下面是用户提供的材料，请按你的规则提取收件人。"
    user_text = lead + ("\n\n" + "\n\n".join(text_parts) if text_parts else "")

    if provider == "Claude":
        content = [{"type": "text", "text": user_text}]
        for img in images:
            data_url = img.get("data_url", "")
            mime = data_url.split(";")[0].replace("data:", "") or "image/png"
            b64 = data_url.split(",", 1)[-1]
            content.append({"type": "image",
                            "source": {"type": "base64", "media_type": mime, "data": b64}})
        resp = httpx.post("https://api.anthropic.com/v1/messages",
                          headers={"x-api-key": api_key,
                                   "anthropic-version": "2023-06-01",
                                   "Content-Type": "application/json"},
                          json={"model": model, "max_tokens": 8192,
                                "system": system,
                                "messages": [{"role": "user", "content": content}]},
                          timeout=240)
        if resp.status_code >= 400:
            raise RuntimeError(_friendly_http_error(resp))
        raw = resp.json()["content"][0]["text"]
    else:
        base = ai_base_url(provider, base_url)
        if not base:
            raise ValueError("「自定义」需要填写 Base URL（形如 https://xxx/v1）")
        # 纯文本材料直接传字符串，兼容只接收 string content 的 OpenAI 兼容接口（DeepSeek/Ollama 等）
        if images:
            user_content = [{"type": "text", "text": user_text}]
            for img in images:
                user_content.append({"type": "image_url", "image_url": {"url": img.get("data_url", "")}})
        else:
            user_content = user_text
        resp = httpx.post(f"{base}/chat/completions",
                          headers=_auth_headers(api_key, provider),
                          json={"model": model, "temperature": 0.1, "max_tokens": 8192,
                                "messages": [{"role": "system", "content": system},
                                             {"role": "user", "content": user_content}]},
                          timeout=240)
        if resp.status_code >= 400:
            raise RuntimeError(_friendly_http_error(resp))
        raw = resp.json()["choices"][0]["message"]["content"]

    return _normalize_rows(_extract_json(raw))


def ai_parse_resume(provider: str, api_key: str, model: str, text: str,
                    base_url: str = "") -> dict:
    """从简历文本里读 姓名/学校/专业/年级/电话/邮箱"""
    if not (text or "").strip():
        raise ValueError("这份文件里没有可读文字（可能是扫描件，先导出成 PDF 或 Word）")
    system = load_soul("resume", "你是简历读取员，只输出 JSON：{\"姓名\":\"\",\"学校\":\"\",\"专业\":\"\",\"年级\":\"\",\"电话\":\"\",\"邮箱\":\"\"}")
    content = ai_chat(provider, api_key, model, [
        {"role": "system", "content": system},
        {"role": "user", "content": f"简历正文：\n\n{text[:30000]}"},
    ], base_url=base_url, timeout=180)
    data = _extract_json(content)
    if isinstance(data, list):
        data = data[0] if data else {}
    if not isinstance(data, dict):
        raise ValueError("AI 没有返回对象")
    out = {}
    for key in ("姓名", "学校", "专业", "年级", "电话", "邮箱"):
        out[key] = str(data.get(key, "") or "").strip()
    out["note"] = str(data.get("note", "") or "").strip()
    return out
