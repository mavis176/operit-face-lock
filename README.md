# operit-face-lock · 锁脸生图

Operit 的一个单文件工具包（ToolPkg 脚本包）：把一张脸锁成基准图，之后每次生图都拿这张脸去改。

它走 OpenAI 兼容接口的 `POST /v1/images/edits`（multipart 上传图片），所以支持 `gpt-image-2.6` 这类支持参考图的模型。

## 安装

1. 下载本库的 `face_lock.js`
2. 在 Operit 里导入：`operit2 package import <路径>/face_lock.js`
3. 启用：`operit2 package enable face_lock`

导入后包名是 `face_lock`，显示名「锁脸生图」，带 5 个工具。

## 用法

```
face_status                         # 看当前锁没锁脸、接口配置齐不齐
set_face_config                     # 配 base_url / api_key / model（如 gpt-image-2.6）
lock_face(file_path=...)            # 把一张图锁成脸，复制到插件配置目录保存
face_status                         # 确认 locked=true
draw_with_face(prompt=..., size=..., file_name=...)   # 用锁好的脸出新图
unlock_face                         # 解除锁脸
```

`draw_with_face` 会把出图存到 `plugins/configs/face_lock/outputs/`，并在 `data` 里返回 `path` 和可直接展示的 `markdown`。

## 注意

- 密钥只存在本机插件配置目录 `plugins/configs/face_lock/face_lock.json`，**不要**写进本仓库、也不要截图外发。
- 基准脸图片存在 `plugins/configs/face_lock/faces/face.{jpg,png,webp}`。
- 需要接口侧支持 multipart 的 `images/edits`；如果中转站只支持 `images/generations`，会报 404 / 不支持该模型。
