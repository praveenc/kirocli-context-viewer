<p align="center">
  <picture>
    <source media="(prefers-color-scheme: dark)" srcset=".github/images/hero-dark.webp">
    <img src=".github/images/hero-light.webp" width="640" alt="친근한 유령이 돋보기로 알록달록한 블록 패널을 들여다보는 모습">
  </picture>
</p>

<p align="center">
  <a href="README.md">English</a> · <a href="README.es.md">Español</a> · <a href="README.fr.md">Français</a> · <a href="README.de.md">Deutsch</a> · <a href="README.ja.md">日本語</a> · 한국어
</p>

# kirocli-context-viewer

[![verify](https://github.com/praveenc/kirocli-context-viewer/actions/workflows/verify.yml/badge.svg?branch=main)](https://github.com/praveenc/kirocli-context-viewer/actions/workflows/verify.yml)
[![Release](https://img.shields.io/github/v/release/praveenc/kirocli-context-viewer)](https://github.com/praveenc/kirocli-context-viewer/releases/latest)
[![Node.js 22.12+](https://img.shields.io/badge/node-%E2%89%A522.12-339933?logo=node.js&logoColor=white)](https://nodejs.org/)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue)](LICENSE)
[![PRs welcome](https://img.shields.io/badge/PRs-welcome-brightgreen)](CONTRIBUTING.md)

> 이 문서는 번역본입니다. [영어 README](README.md)와 내용이 다르면 영어판이 우선합니다. 화면과 사용자 가이드는 영어로 제공됩니다.

Kiro CLI 세션의 컨텍스트 윈도우를 무엇이 채우고 있는지, 비용이 얼마나 드는지 세션이 실행되는 동안 확인하세요.

이 뷰어는 Kiro CLI가 사용자의 컴퓨터에 기록하는 세션 파일을 읽습니다. 시스템 지침, 스티어링 파일, 도구 스키마, 스킬, 프롬프트, 응답, 도구 호출, 도구 결과 등 윈도우의 모든 부분을 블록으로 보여 줍니다. 블록마다 크기와 윈도우에서 차지하는 비율을 볼 수 있습니다. 페이지를 열면 다섯 가지 수치와 개선할 항목 목록이 먼저 나타납니다. 각 항목을 클릭하면 그 원인이 되는 턴, 요청 또는 블록이 바로 열립니다.

에이전트를 변경할 때 사용해 보세요. 변경 사항을 적용해 세션을 실행한 다음, 푸시하기 전에 컨텍스트와 소모되는 크레딧을 비교할 수 있습니다.

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="docs/images/session-view-dark.png">
  <img src="docs/images/session-view.png" alt="세션 대시보드: 다섯 가지 수치, What to fix, 각 요청 이후의 컨텍스트 차트, 각 턴에서 추가된 내용">
</picture>

블록을 열면 그 블록이 왜 있는지, 어떻게 줄일 수 있는지, 어떤 내용인지 볼 수 있습니다.

![대시보드 위에 열린 인스펙터: 사용 중인 윈도우의 55%를 차지하는 테스트 실행과 그 이유 및 해결 방법](docs/images/inspector.png)

스크린샷은 테스트용 데이터입니다. 표시된 이름과 숫자는 모두 지어낸 것입니다.

## 시작하기 전에

다음이 필요합니다.

- **Node.js 22.12 이상** 및 npm. 확인하려면 `node --version`을 실행하세요.
- **Kiro CLI 3.14** 또는 비슷한 버전. 뷰어는 `~/.kiro/sessions/`의 세션 저장소를 읽습니다. `~/.kiro/sessions/cli/`에 있는 이전 저장소는 읽지 않습니다.
- **Linux 또는 macOS** 및 최신 브라우저: Chrome 123, Firefox 120, Safari 17.5 이상.
- **혼자만 사용하는 호스트**. 뷰어에는 로그인 기능이 없습니다. [개인정보 보호 및 보안](docs/guide.md#privacy-and-security)을 참고하세요.

## 설치

1. 코드를 받습니다.

   ```sh
   git clone https://github.com/praveenc/kirocli-context-viewer.git
   cd kirocli-context-viewer
   ```

2. 의존성을 설치합니다. 이 단계에서 뷰어도 함께 빌드됩니다.

   ```sh
   npm install
   ```

나중에 업데이트하려면 같은 폴더에서 `git pull`을 실행한 다음 `npm install`을 실행하세요.

## 실행

1. 저장소 폴더에서 뷰어를 시작합니다.

   ```sh
   npm start
   ```

   수신 대기 중인 주소와 URL이 출력됩니다.

   ```text
   kcv listening on 127.0.0.1:4680
   http://127.0.0.1:4680/
   ```

2. 브라우저에서 URL을 엽니다.
3. 목록에서 세션을 선택합니다. 가장 최근에 시작한 세션이 맨 위에 있습니다.
   - 세션을 찾으려면 검색 상자에 입력하세요. `/`를 누르면 검색 상자로 이동하고, 일치하는 세션이 하나뿐일 때 Enter를 누르면 그 세션이 열립니다.
   - 목록을 좁히려면 에이전트, 폴더, 기간 또는 상태를 선택하세요. 목록에서 에이전트 이름을 클릭하면 해당 에이전트의 세션만 표시됩니다.
   - 열 제목을 클릭하면 그 열을 기준으로 정렬됩니다.
4. 평소처럼 Kiro CLI를 사용합니다. Kiro CLI가 세션에 기록할 때마다 화면이 업데이트됩니다. 페이지를 새로 고칠 필요가 없습니다.
5. 세션 목록으로 돌아가려면 왼쪽 위의 **Kiro context viewer**를 클릭합니다.
6. 뷰어를 중지하려면 Ctrl+C를 누릅니다.

`npm start`에 옵션을 전달하려면 옵션 앞에 `--`를 붙이세요. 예: `npm start -- --port 4600`

목록으로 돌아가지 않고 다른 세션을 열려면 상단 바에서 **Sessions**를 클릭하세요. 현재 화면 위에 목록이 열리고 필터는 그대로 유지됩니다. 닫으려면 Escape를 누르세요.

![검색 상자와 필터가 있는 세션 목록](docs/images/session-list.png)

아직 모델 요청이 없는 세션은 숨겨져 있습니다. 보려면 *Show sessions with no model request*를 선택하세요.

### 선택 사항: 어느 폴더에서나 `kcv`로 실행하기

`npm start`는 저장소 폴더에서만 작동합니다. 짧은 명령 `kcv`로 어느 폴더에서나 뷰어를 시작하려면 다음과 같이 하세요.

1. 저장소 폴더에서 다음을 실행합니다.

   ```sh
   npm link
   ```

   아무 출력 없이 끝날 수 있습니다. 정상입니다.

2. 새 터미널 창을 엽니다.
3. `kcv --version`을 실행합니다. `0.4.0`과 같은 버전이 출력됩니다.

3단계에서 `command not found`가 출력되면 npm이 명령을 설치하는 폴더가 `PATH`에 없는 것입니다.

1. `npm prefix -g`를 실행합니다. `/opt/homebrew` 또는 `~/.nvm/versions/node/v22.12.0`과 같은 폴더가 출력됩니다.
2. Node.js를 mise로 설치했다면 `mise reshim`을 실행하고, asdf로 설치했다면 `asdf reshim nodejs`를 실행합니다. 그런 다음 3단계를 다시 수행합니다.
3. 그 외의 경우에는 출력된 폴더 안의 `bin` 폴더를 `PATH`에 추가합니다. macOS의 기본 셸인 zsh에서는 다음 명령을 실행한 다음 새 터미널 창을 엽니다.

   ```sh
   echo 'export PATH="$(npm prefix -g)/bin:$PATH"' >> ~/.zshrc
   ```

`kcv` 대신 언제든지 `npm start --`를 사용할 수 있습니다. 이 README의 나머지 부분에서 `kcv`와 `npm start --`는 같은 동작을 합니다.

### 옵션

| 옵션 | 용도 |
|---|---|
| `--port 4680` | 다른 포트에서 수신 대기합니다. `--port 0`은 비어 있는 포트를 선택합니다. |
| `--session sess_<id>` | 이 세션을 여는 URL을 출력합니다. |
| `--open` | 기본 브라우저에서 URL을 엽니다. |
| `--kiro-home ~/.kiro` | 다른 폴더에 있는 Kiro CLI 홈을 읽습니다. |
| `--help` | 모든 명령과 옵션을 표시합니다. |

### 다른 컴퓨터에서 보기

뷰어는 127.0.0.1에서만 수신 대기합니다. 원격 호스트에서 실행 중인 뷰어를 노트북에서 보려면 SSH로 포트를 포워딩하세요. 포트를 네트워크에 공개하지 마세요.

1. 노트북에서 다음을 실행합니다.

   ```sh
   ssh -L 4680:127.0.0.1:4680 you@devbox
   ```

2. 해당 SSH 세션에서 원격 호스트의 저장소 폴더로 이동해 `npm start`를 실행합니다.
3. 노트북에서 `http://127.0.0.1:4680/`을 엽니다.

### 문제가 생겼을 때

| 메시지 또는 증상 | 해결 방법 |
|---|---|
| `kcv: port 4680 is in use` | 다른 프로그램이 포트를 사용하고 있습니다. `npm start -- --port 4700`을 실행하거나, 비어 있는 아무 포트나 쓰려면 `npm start -- --port 0`을 실행하세요. |
| `kcv: no session store at …/sessions` | Kiro CLI가 아직 세션을 기록하지 않았습니다. `kiro-cli`를 한 번 실행하세요. Kiro CLI 홈이 다른 폴더에 있다면 `--kiro-home`을 지정하세요. |
| `kcv: command not found` | 저장소 폴더에서 `npm start --`를 사용하거나 [선택 사항: 어느 폴더에서나 `kcv`로 실행하기](#선택-사항-어느-폴더에서나-kcv로-실행하기)를 참고하세요. |
| 세션 목록이 비어 있음 | 뷰어는 V3 세션만 표시합니다. `~/.kiro/sessions/`에 파일이 있는지 확인하세요. |
| 페이지에 "This session does not exist"가 표시됨 | 링크가 잘못되었거나 세션 파일이 없어졌습니다. *Show all sessions*를 클릭하세요. |
| Kiro CLI 업그레이드 후 숫자가 이상함 | `kcv doctor`를 실행하세요. [Kiro CLI 업그레이드 후](docs/guide.md#after-a-kiro-cli-upgrade)를 참고하세요. |

## 더 알아보기

나머지 내용은 [사용자 가이드](docs/guide.md)(영어)에 있습니다.

- [화면 읽는 법](docs/guide.md#read-the-view): 각 패널과 각 숫자의 출처.
- [Kiro CLI 업그레이드 후](docs/guide.md#after-a-kiro-cli-upgrade): `kcv doctor`로 뷰어를 점검하는 방법.
- [블록 유형 추가](docs/guide.md#add-a-block-type): 코드를 바꾸지 않고 블록 유형을 추가하거나 이름을 바꾸는 방법.
- [제한 사항](docs/guide.md#limits): Kiro CLI가 기록하지 않는 것과 뷰어가 보여 줄 수 없는 것.
- [개인정보 보호 및 보안](docs/guide.md#privacy-and-security): 뷰어가 읽고, 저장하고, 마스킹하는 것.
- [개발](docs/guide.md#develop): 테스트와 전체 검증을 실행하는 방법.

## 기여하기

버그 신고와 풀 리퀘스트를 환영합니다. 먼저 [CONTRIBUTING.md](CONTRIBUTING.md)를 읽어 주세요. 실제 세션 내용은 절대 게시하지 마세요. 비밀 정보가 들어 있을 수 있습니다.

## 라이선스

MIT. [LICENSE](LICENSE)를 참고하세요. 페이지는 [SIL Open Font License](src/web/fonts/)에 따라 Inter와 JetBrains Mono 글꼴을 사용합니다.
