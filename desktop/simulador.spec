# -*- mode: python ; coding: utf-8 -*-
# Gera o SimuladorIcamento.exe (arquivo único). Uso, na pasta desktop:
#   pyinstaller simulador.spec
# Antes, compile o frontend:  cd ..\frontend && npm ci && npm run build
from PyInstaller.utils.hooks import collect_submodules, collect_data_files

hidden = (collect_submodules('uvicorn') + collect_submodules('app')
          + collect_submodules('sqlalchemy.dialects.sqlite') + collect_submodules('reportlab.graphics')
          + ['email_validator', 'argon2', 'argon2._ffi', 'jwt'])
datas = ([('../backend/app/data', 'app/data'), ('../frontend/dist', 'frontend')]
         + collect_data_files('tzdata'))  # o PDF usa só as fontes padrão do ReportLab (sem arquivos extras)

a = Analysis(['launcher.py'], pathex=['../backend'], binaries=[], datas=datas, hiddenimports=hidden,
             hookspath=[], runtime_hooks=[],
             excludes=['tkinter', 'pytest', 'unittest', 'pydoc', 'PIL.ImageQt', 'PIL.ImageTk',
                       'PIL.AvifImagePlugin', 'PIL.WebPImagePlugin', 'PIL.ImageCms'],
             noarchive=False)
# extensões do Pillow que o sistema não usa (AVIF, WebP, perfis de cor): deixam o .exe bem menor
a.binaries = [b for b in a.binaries if not any(x in b[0] for x in ('_avif', '_webp', '_imagingcms'))]
pyz = PYZ(a.pure)
exe = EXE(pyz, a.scripts, a.binaries, a.datas, [], name='SimuladorIcamento', debug=False,
          strip=False, upx=False, console=True, icon='icone.ico', version='versao.txt')
