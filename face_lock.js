/* METADATA
{
  "name": "face_lock",
  "version": "1.0.0",
  "display_name": {"zh": "锁脸生图", "en": "Face Lock"},
  "description": {"zh": "把一张脸锁成基准图，之后每次生图都拿这张脸去改（走 OpenAI 兼容接口的 images/edits，支持 gpt-image-2.6）。", "en": "Lock one face image as the identity reference and reuse it for every later image edit."},
  "enabledByDefault": true,
  "category": "Image",
  "tools": [
    {
      "name": "lock_face",
      "description": {"zh": "把一张本地图片锁成基准脸。会复制到插件配置目录保存。", "en": "Lock a local image as the reference face."},
      "parameters": [
        {"name": "file_path", "type": "string", "required": true, "description": {"zh": "本地图片的绝对路径。", "en": "Absolute path of the local image."}},
        {"name": "name", "type": "string", "required": false, "description": {"zh": "给这张脸起的名字，可以不填。", "en": "Optional name for this face."}}
      ]
    },
    {
      "name": "face_status",
      "description": {"zh": "查看当前锁的是哪张脸，以及接口配置是否齐全（不返回密钥）。", "en": "Show the locked face and whether the connection is configured."},
      "parameters": []
    },
    {
      "name": "unlock_face",
      "description": {"zh": "解除锁脸。", "en": "Unlock the current face."},
      "parameters": []
    },
    {
      "name": "set_face_config",
      "description": {"zh": "设置锁脸生图用的接口地址、密钥和模型。已存在的配置不用重复设置。", "en": "Set the endpoint, key and model."},
      "parameters": [
        {"name": "base_url", "type": "string", "required": false, "description": {"zh": "形如 https://example.com/v1 的接口根地址。", "en": "API base URL like https://example.com/v1"}},
        {"name": "api_key", "type": "string", "required": false, "description": {"zh": "接口密钥。", "en": "API key."}},
        {"name": "model", "type": "string", "required": false, "description": {"zh": "模型 ID，例如 gpt-image-2.6。", "en": "Model id, e.g. gpt-image-2.6"}},
        {"name": "size", "type": "string", "required": false, "description": {"zh": "默认图片尺寸，例如 1024x1536。", "en": "Default size, e.g. 1024x1536"}}
      ]
    },
    {
      "name": "draw_with_face",
      "description": {"zh": "用锁定的那张脸生成一张新图：把这张脸作为参考图提交给 images/edits，出图存到插件目录并返回展示引用。", "en": "Generate a new image using the locked face as reference via images/edits."},
      "parameters": [
        {"name": "prompt", "type": "string", "required": true, "description": {"zh": "画面描述：场景、动作、光线，尽量写清「保留原来的脸」。", "en": "Scene description."}},
        {"name": "size", "type": "string", "required": false, "description": {"zh": "图片尺寸，例如 1024x1536；不填用默认。", "en": "Image size."}},
        {"name": "model", "type": "string", "required": false, "description": {"zh": "临时指定模型；不填用默认。", "en": "Override model."}},
        {"name": "file_name", "type": "string", "required": false, "description": {"zh": "输出文件名前缀。", "en": "Output file name prefix."}}
      ]
    }
  ]
}
*/

const FaceLock = (function () {
    const PACKAGE = "face_lock";
    const CONFIG_FILE = () => getPluginConfigDir() + "/face_lock.json";

    async function readConfig() {
        try {
            const r = await Tools.Files.read(CONFIG_FILE());
            if (r && typeof r.content === "string" && r.content.trim()) {
                return JSON.parse(r.content);
            }
        } catch (e) { /* 没配过就算了 */ }
        return {};
    }

    function writeConfig(cfg) {
        return Tools.Files.write(CONFIG_FILE(), JSON.stringify(cfg, null, 2));
    }

    async function ensureDir(path) {
        try {
            const info = await Tools.Files.exists(path);
            if (info && info.exists) return true;
        } catch (e) { /* ignore */ }
        try { await Tools.Files.mkdir(path); } catch (e) { /* ignore */ }
        return false;
    }

    function mask(s) {
        if (!s) return "";
        const t = String(s);
        if (t.length <= 10) return "***";
        return t.slice(0, 4) + "***" + t.slice(-4);
    }

    async function lock_face(params) {
        const p = params || {};
        if (!p.file_path) throw new Error("缺少 file_path。");
        const ex = await Tools.Files.exists(p.file_path);
        if (!ex || !ex.exists) throw new Error("找不到这个文件：" + p.file_path);

        const dir = getPluginConfigDir() + "/faces";
        await ensureDir(dir);
        const lower = String(p.file_path).toLowerCase();
        const ext = lower.endsWith(".png") ? "png" : lower.endsWith(".webp") ? "webp" : "jpg";
        const target = dir + "/face." + ext;

        const cp = await Tools.Files.copy(p.file_path, target, false);
        if (cp && cp.successful === false) throw new Error("复制失败：" + (cp.details || ""));

        const cfg = await readConfig();
        cfg.face_path = target;
        cfg.face_name = p.name || cfg.face_name || "";
        cfg.locked_at = new Date().toISOString();
        await writeConfig(cfg);

        return {
            success: true,
            message: "锁好了。以后生图都用这张脸。",
            data: { face_path: target, face_name: cfg.face_name, locked_at: cfg.locked_at }
        };
    }

    async function face_status() {
        const cfg = await readConfig();
        let exists = false;
        if (cfg.face_path) {
            try { const e = await Tools.Files.exists(cfg.face_path); exists = !!(e && e.exists); } catch (err) { /* ignore */ }
        }
        return {
            success: true,
            message: cfg.face_path && exists ? "当前已锁脸：" + (cfg.face_name || "") : "还没有锁脸。",
            data: {
                locked: !!(cfg.face_path && exists),
                face_path: cfg.face_path || "",
                face_name: cfg.face_name || "",
                locked_at: cfg.locked_at || "",
                base_url: cfg.base_url || "",
                model: cfg.model || "",
                size: cfg.size || "",
                api_key: mask(cfg.api_key)
            }
        };
    }

    async function unlock_face() {
        const cfg = await readConfig();
        cfg.face_path = "";
        cfg.face_name = "";
        cfg.locked_at = "";
        await writeConfig(cfg);
        return { success: true, message: "已解除锁脸。" };
    }

    async function set_face_config(params) {
        const p = params || {};
        const cfg = await readConfig();
        if (p.base_url) cfg.base_url = String(p.base_url).replace(/\/+$/, "");
        if (p.api_key) cfg.api_key = String(p.api_key);
        if (p.model) cfg.model = String(p.model);
        if (p.size) cfg.size = String(p.size);
        await writeConfig(cfg);
        return {
            success: true,
            message: "配置已保存。",
            data: { base_url: cfg.base_url || "", model: cfg.model || "", size: cfg.size || "", api_key: mask(cfg.api_key) }
        };
    }

    function contentOf(res) {
        if (!res) return "";
        if (typeof res === "string") return res;
        if (typeof res.content === "string") return res.content;
        if (typeof res.body === "string") return res.body;
        if (typeof res.data === "string") return res.data;
        return "";
    }

    async function draw_with_face(params) {
        const p = params || {};
        if (!p.prompt) throw new Error("缺少 prompt。");
        const cfg = await readConfig();
        if (!cfg.face_path) throw new Error("还没锁脸。先用 lock_face 锁一张。");

        const base = cfg.base_url || "https://api.openai.com/v1";
        const key = cfg.api_key || "";
        const model = p.model || cfg.model || "gpt-image-2.6";
        const size = p.size || cfg.size || "";

        const form = { model: model, prompt: String(p.prompt) };
        if (size) form.size = size;

        const res = await Tools.Net.uploadFile({
            url: base + "/images/edits",
            method: "POST",
            headers: {
                "Authorization": "Bearer " + key,
                "Accept": "application/json"
            },
            form_data: form,
            files: [
                {
                    field_name: "image",
                    file_path: cfg.face_path,
                    content_type: cfg.face_path.toLowerCase().endsWith(".png") ? "image/png" : "image/jpeg",
                    file_name: "face." + (cfg.face_path.toLowerCase().endsWith(".png") ? "png" : "jpg")
                }
            ],
            ignore_ssl: false
        });

        const status = res && typeof res.statusCode === "number" ? res.statusCode : 0;
        const text = contentOf(res);
        if (status && (status < 200 || status >= 400)) {
            throw new Error("接口返回 " + status + "：" + text.slice(0, 300));
        }

        let parsed = null;
        try { parsed = JSON.parse(text); } catch (e) { /* fall through */ }
        if (!parsed || !parsed.data || !parsed.data.length) {
            throw new Error("接口没给出图：" + text.slice(0, 300));
        }

        const item = parsed.data[0];
        const outDir = getPluginConfigDir() + "/outputs";
        await ensureDir(outDir);
        const slug = String(p.file_name || "facelock").replace(/[^a-zA-Z0-9_\-\u3400-\u9fff]/g, "-").slice(0, 40) || "facelock";
        const stamp = Date.now();
        const outPath = outDir + "/" + slug + "-" + stamp + ".png";

        if (item.b64_json) {
            const saved = await Tools.Files.writeBinary(outPath, item.b64_json);
            if (saved && saved.successful === false) throw new Error("保存失败：" + (saved.details || ""));
        } else if (item.url) {
            const saved = await Tools.Files.download(item.url, outPath);
            if (saved && saved.successful === false) throw new Error("下载失败：" + (saved.details || ""));
        } else {
            throw new Error("返回里既没有 b64_json 也没有 url。");
        }

        return {
            success: true,
            message: "画好了。",
            data: {
                path: outPath,
                markdown: "![锁脸生图](" + outPath + ")",
                model: model,
                size: size || "default"
            }
        };
    }

    async function wrapToolExecution(func, params) {
        try {
            const result = await func(params);
            complete(result);
        } catch (error) {
            complete({
                success: false,
                message: "出错: " + (error && error.message ? error.message : String(error)),
                data: { error: String(error) }
            });
        }
    }

    async function main() {
        const cfg = await readConfig();
        complete({
            success: true,
            message: "锁脸生图已加载。",
            data: { locked: !!cfg.face_path, face_path: cfg.face_path || "", model: cfg.model || "" }
        });
    }

    return {
        lock_face: (params) => wrapToolExecution(lock_face, params),
        face_status: (params) => wrapToolExecution(face_status, params),
        unlock_face: (params) => wrapToolExecution(unlock_face, params),
        set_face_config: (params) => wrapToolExecution(set_face_config, params),
        draw_with_face: (params) => wrapToolExecution(draw_with_face, params),
        main
    };
})();

exports.lock_face = FaceLock.lock_face;
exports.face_status = FaceLock.face_status;
exports.unlock_face = FaceLock.unlock_face;
exports.set_face_config = FaceLock.set_face_config;
exports.draw_with_face = FaceLock.draw_with_face;
