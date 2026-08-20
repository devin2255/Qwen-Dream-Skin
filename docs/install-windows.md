# 安装千问办公 Dream Skin（Windows）

给已经安装的官方 **千问办公（QwenWorkCN）** 加一层外部皮肤。不改官方安装目录、不改 `app.asar`、不碰代码签名。

## 安装

1. 先装官方千问办公。
2. 本机安装 [Inno Setup 6](https://jrsoftware.org/isinfo.php)（只在你要自己打包时需要）。
3. 开发者打包：

```powershell
powershell -NoProfile -File .\scripts\build-installer.ps1
```

产物：`installer/dist/QwenWorkDreamSkin-Setup-v<version>.exe`  
当前用户安装，不要求管理员。默认目录 `%LOCALAPPDATA%\Programs\QwenWorkDreamSkin`。

安装器会：

- 自带 `runtime/node/node.exe`（从 nodejs.org 下载并核对 SHA-256）
- 注册 `qwenwork-dream-skin://` 一键换肤协议
- 开始菜单快捷方式：启动皮肤 / 还原

找不到官方 `Launcher.exe` 时安装会失败并提示先装千问办公。

卸载会先跑还原脚本。

## 开发者直接跑

```powershell
npm start
```

托盘可以换图、导入 ZIP、保存主题、粘贴 `dreamskin://apply?version=ver_…` 链接（校验 api.dreamskin.cc 的来源与 SHA-256 后再装）。
