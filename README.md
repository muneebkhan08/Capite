<p align="center">
  <a href="https://github.com/muneebkhan08/Capite">
    <img src="docs/capite-logo.png" alt="Capite Logo - Open Source AI Video Caption Generator" width="160" style="border-radius: 28px; box-shadow: 0 12px 36px rgba(0,0,0,0.25);" />
  </a>
</p>

<h1 align="center">Capite — Free, Open-Source AI Video Caption Generator</h1>

<p align="center">
  <strong>A self-hosted animated subtitle studio for TikTok, Instagram Reels, YouTube Shorts, podcasts, and social video</strong>
</p>

<p align="center">
  Turn spoken video into editable, word-timed animated captions with local AI.<br/>
  <strong>27 motion styles</strong> &bull; <strong>Interactive word-level transcript editor</strong> &bull; <strong>Fast in-place re-rendering</strong> &bull; <strong>MP4, SRT, VTT, TXT & ASS export</strong> &bull; <strong>100+ languages</strong> &bull; <strong>Self-hosted and private</strong> &bull; <strong>MIT licensed</strong>.
</p>

<p align="center">
  <a href="https://github.com/muneebkhan08/Capite/blob/main/LICENSE"><img src="https://img.shields.io/badge/License-MIT-blue.svg?style=flat-square" alt="License: MIT"></a>
  <a href="https://github.com/muneebkhan08/Capite"><img src="https://img.shields.io/badge/Alternative%20To-Submagic%20%7C%20CapCut-9333ea.svg?style=flat-square" alt="Submagic and CapCut Alternative"></a>
  <a href="https://github.com/muneebkhan08/Capite"><img src="https://img.shields.io/badge/Docker-Ready-2496ED?style=flat-square&logo=docker&logoColor=white" alt="Docker Ready"></a>
  <a href="https://github.com/muneebkhan08/Capite"><img src="https://img.shields.io/badge/Next.js-16%20(React%2019)-000000?style=flat-square&logo=next.js&logoColor=white" alt="Next.js 16"></a>
  <a href="https://github.com/muneebkhan08/Capite"><img src="https://img.shields.io/badge/Python-3.11+-3776AB?style=flat-square&logo=python&logoColor=white" alt="Python 3.11+"></a>
  <a href="https://github.com/muneebkhan08/Capite"><img src="https://img.shields.io/badge/AI-faster--whisper-brightgreen.svg?style=flat-square" alt="faster-whisper"></a>
  <a href="https://github.com/muneebkhan08/Capite"><img src="https://img.shields.io/badge/Styles-27%20Motion%20Presets-orange.svg?style=flat-square" alt="27 Motion Presets"></a>
  <a href="https://github.com/muneebkhan08/Capite"><img src="https://img.shields.io/badge/Export-MP4%20%7C%20SRT%20%7C%20VTT%20%7C%20ASS-green.svg?style=flat-square" alt="Export Formats"></a>
  <a href="https://www.linkedin.com/in/muhammadmuneebkhan8304/"><img src="https://img.shields.io/badge/LinkedIn-Connect-0A66C2?style=flat-square&logo=linkedin&logoColor=white" alt="LinkedIn"></a>
  <a href="mailto:muneebkhan08304@gmail.com"><img src="https://img.shields.io/badge/Email-Contact-EA4335?style=flat-square&logo=gmail&logoColor=white" alt="Email"></a>
</p>

<p align="center">
  <img src="docs/screenshots/capite-hero-landing.jpg" alt="Capite — Best Open Source AI Video Caption Generator Studio Interface" width="950" style="border-radius: 12px; border: 1px solid rgba(255,255,255,0.12); box-shadow: 0 20px 40px -15px rgba(0,0,0,0.15);">
</p>

<p align="center">
  <a href="#-quick-start-guide"><strong>Get started</strong></a> &bull;
  <a href="#-why-capite-competitor-comparison-matrix">Compare alternatives</a> &bull;
  <a href="docs/API.md">Read the API docs</a> &bull;
  <a href="llms.txt">AI assistant guide</a>
</p>

---

## 📑 Table of Contents

1. [About Capite](#-about-capite)
2. [Who Capite Is For](#-who-capite-is-for)
3. [Why Capite? (Competitor Comparison Matrix)](#-why-capite-competitor-comparison-matrix)
4. [Interface & Studio Showcase](#-interface--studio-showcase)
5. [Key Features & Capabilities](#-key-features--capabilities)
6. [27 Built-In Viral Caption Styles](#-27-built-in-viral-caption-styles)
7. [Quick Start Guide](#-quick-start-guide)
   - [Docker Compose Setup (Recommended)](#1-docker-compose-recommended)
   - [Local Development Setup](#2-local-development-setup)
8. [Complete Usage Guide](#-complete-usage-guide)
9. [Subtitle & Video Export Formats (.SRT, .VTT, .TXT, .ASS)](#-subtitle--video-export)
10. [System Architecture](#-system-architecture)
11. [REST API Reference](#-rest-api-reference)
12. [Configuration & Environment Variables](#-configuration--environment-variables)
13. [Frequently Asked Questions (FAQ)](#-frequently-asked-questions-faq)
14. [Supported Use Cases](#-supported-use-cases)
15. [Documentation Index](#-documentation-index)
16. [Creator & Contact](#-creator--contact)
17. [License](#-license)

---

## ⚡ About Capite

**Capite** is a free, self-hosted **open-source AI video caption generator** and animated subtitle studio. It is for creators, video editors, podcasters, and developers who want word-timed captions for short-form video (TikTok, Instagram Reels, and YouTube Shorts) or longer videos without sending footage to a third-party caption service.

### Why Capite is Different
- **100% Free & Open Source**: Full source code access under the permissive MIT License.
- **No Capite Subscription**: The code is MIT licensed; run it on your own computer or infrastructure without a Capite account or per-video credits.
- **Zero Watermarks**: Clean, broadcast-quality video exports with no forced branding.
- **Configurable Instance Limits**: File-size, duration, concurrency, and cleanup limits are yours to set for your hardware and deployment.
- **100% Private & Self-Hosted**: All speech-to-text transcription and video rendering occurs locally on your hardware. Your footage never touches third-party servers.

### The Production Stack
- **AI Speech Recognition**: Powered by `faster-whisper` (CTranslate2-optimized Whisper models) providing blazing-fast, offline speech-to-text with millisecond-accurate word timestamps.
- **Motion Typography Engine**: `pysubs2` + `FFmpeg libass` rendering broadcast-grade ASS subtitle animations directly into high-definition video at visually lossless quality (CRF 18).
- **Web Studio**: Next.js 16 (React 19) App Router, Tailwind CSS v4, and a warm paper-inspired Oat & Clay design system with responsive dark and light modes.

## 👋 Who Capite Is For

Choose Capite when you need a **free caption generator**, an **open-source subtitle generator**, or a **self-hosted alternative to cloud caption tools**:

- **Short-form creators** who want animated, word-highlight captions for TikTok, Instagram Reels, and YouTube Shorts.
- **Podcast and interview editors** who need an editable transcript, accurate word timing, and standard subtitle exports.
- **Privacy-conscious teams** that cannot upload client footage to a third-party service.
- **Developers and agencies** who want to run, audit, customize, or integrate a local `faster-whisper` and FFmpeg caption workflow.

---

## ⚖️ Why Capite? Competitor Comparison Matrix

Looking for a **Submagic alternative**, **CapCut auto captions alternative**, **OpusClip alternative**, or **AutoCut alternative**? Capite covers the captioning and animated-subtitle workflow with software you can inspect and run yourself.

| If you are considering | Capite is a strong fit when you need |
|---|---|
| **Submagic** | A self-hosted, MIT-licensed caption studio with local processing, editable word timing, and animated styles. |
| **CapCut auto captions** | A dedicated caption workflow with standard SRT, VTT, TXT, ASS, and burned-in MP4 export. |
| **OpusClip** | Caption generation and subtitle styling for footage you have already selected or edited. Capite does not claim to replace automated clip selection. |
| **AutoCut, VEED, or Captions** | A local, auditable workflow where your deployment settings—not a vendor plan—control file, duration, and concurrency limits. |

Capite does not make claims about competitors' current pricing or feature sets; those change often. Compare the workflow that matters to you: local ownership, caption editing, motion styling, subtitle exports, and self-hosting.

---

## 📸 Interface & Studio Showcase

### 1. Interactive Studio & Word-Level Transcript Editor
Fix transcription typos, adjust word timing, customize styles, and re-render in seconds — all in one unified workspace.

<p align="center">
  <img src="docs/screenshots/capite-studio-editor.jpg" alt="Capite Studio - Word-Level Transcript Editor and Synchronized Video Player" width="950" style="border-radius: 12px; border: 1px solid rgba(255,255,255,0.12); box-shadow: 0 20px 40px -15px rgba(0,0,0,0.15);">
</p>

- **Click-to-Seek Word Chips**: Every word is rendered as an interactive chip. Click any word to jump playback directly to that millisecond.
- **Direct Inline Editing**: Fix transcription typos, technical terms, or names immediately in the script cards.
- **Timing Nudge Controls**: Adjust sentence segment boundaries with `-0.1s` / `+0.1s` micro-nudges.
- **Batch Text Tools**: Built-in Find & Replace, text casing converters (`AA` UPPERCASE, `Aa` Title Case, `aa` lowercase), auto-scroll follower, and one-click copy.
- **Synchronized Video Player**: Variable playback speed (`0.75x`, `1x`, `1.25x`, `1.5x`), frame seeking, and instant preview.

---

### 2. 27 Caption Styles & Live Mobile Mockup Preview
Browse trending, editorial, pop, and tech styles with a responsive live phone preview before processing.

<p align="center">
  <img src="docs/screenshots/capite-style-picker.jpg" alt="Capite Style Picker and Live Social Media Mobile Mockup" width="950" style="border-radius: 12px; border: 1px solid rgba(255,255,255,0.12); box-shadow: 0 20px 40px -15px rgba(0,0,0,0.15);">
</p>

- **Categorized Presets**: Filter through *Trending (8)*, *Clean & Tech (5)*, *Editorial & Film (6)*, and *Pop & Expressive (8)*.
- **Style Details**: Real-time descriptions of animation types, active fonts, and recommended content formats (e.g., Podcasts, TikTok, Reels, Financial, Documentaries).
- **Interactive Positioning**: Drag subtitles up or down on the phone screen or use quick presets (`Top`, `Middle`, `Bottom`).
- **Dynamic Backgrounds**: Test subtitle visibility against multiple mock backdrops (`Cinematic`, `Dark Glass`, `Light`, `Grid`).

---

### 3. Motion & Style Customizer & Light/Dark Themes
Fine-tune fonts, animation physics, weight transitions, and color shaders.

| Studio Style & Motion Panel | Paper Oat Light Mode |
|:---:|:---:|
| ![Capite Studio Motion and Style Editor](docs/screenshots/capite-studio-style-motion.png) | ![Capite Light Mode Theme](docs/screenshots/capite-hero-light.jpg) |
| *Customize fonts, font weights, weight transitions, casing, and custom color shaders.* | *Warm, paper-inspired oat light palette with accessible WCAG AA contrast.* |

---

## ✨ Key Features & Capabilities

- **🔥 27 Viral Caption Styles**: Inspired by top content creators across TikTok, YouTube Shorts, and Instagram Reels (Hormozi, MrBeast, Crimson Pop, Podcast Viral, Submagic Storyteller, Ali Abdaal, Vox Explainer, and more).
- **⚡ 7 Motion Typography Engines**: Dynamic Word Highlight, Karaoke Fill, Pop-In / Spring, Elastic Bounce, Smooth Zoom / Scale, Neon Glow, and Accent Highlight Box.
- **🎯 Word-Level Millisecond Accuracy**: Powered by OpenAI's Whisper through `faster-whisper` (CTranslate2) for instant, accurate word boundary timestamps.
- **📝 Interactive Live Studio Suite**: Word-level transcript editing, click-to-seek playback, millisecond timestamp adjustment, and keyboard shortcuts (`Space` to play/pause).
- **⚡ Instant In-Place Re-Rendering**: Updated words or picked a new motion style? Re-burn your video in seconds without re-running transcription!
- **📥 Universal Subtitle & Video Export**: Download hardcoded HD MP4, SubRip (`.srt`), WebVTT (`.vtt`), plain text (`.txt`), or Advanced SubStation Alpha (`.ass`).
- **🌍 100+ Languages with Script-Aware Fonts**: Automatic language detection with script-aware font fallback (Latin, CJK, Arabic, Devanagari, Thai, Hebrew, Cyrillic).
- **🔒 100% Private, Local & Self-Hosted**: Your videos, audio, and transcripts never leave your computer. No external API keys needed.
- **🎨 Modern Oat & Clay Design System**: Crafted with Next.js 16, React 19, and Tailwind CSS v4 for an elegant, distraction-free editing experience.

---

## 🎨 27 Built-In Viral Caption Styles

| Preset ID | Name | Category | Animation Engine | Primary Color | Highlight Color | Best For |
|---|---|---|---|---|---|---|
| `hormozi` | Hormozi | Trending | Word Highlight | White `#FFFFFF` | Cyan `#00FFFF` | Business, Hooks & Motivation |
| `mrbeast` | MrBeast | Trending | Word Highlight | Yellow `#FFFF00` | Orange `#FF6600` | Gaming & High-Energy Shorts |
| `crimson-pop` | Crimson Pop | Trending | Box Pop | White `#FFFFFF` | Crimson `#DC2626` | High-Retention Viral Hooks |
| `podcast-viral` | Podcast Viral | Trending | Word Highlight | White `#FFFFFF` | Electric Lime `#A3E635` | Podcasts & Interview Clips |
| `fintech-wealth` | Fintech & Wealth | Trending | Neon Glow | Fluorescent `#E0E7FF` | Emerald `#10B981` | Finance, Crypto & Tech |
| `dark-documentary`| Dark Documentary | Trending | Smooth Scale | Pale Gray `#F1F5F9` | Crimson `#E11D48` | Crime & Mystery Documentaries |
| `submagic` | Submagic Storyteller | Trending | Elastic Bounce | Cream `#FEF9C3` | Vivid Purple `#A855F7` | Narrative Reels & Storytelling |
| `dark-psychology` | Dark Psychology | Trending | Neon Glow | Pure White `#FFFFFF` | Blood Red `#DC2626` | Philosophy & Thrillers |
| `classic` | Classic | Trending | Word Highlight | White `#FFFFFF` | Yellow `#FFFF00` | General Short-Form Subtitles |
| `ali-abdaal` | Ali Abdaal | Trending | Word Highlight | Soft Cream `#FFFBEB` | Pastel Blue `#38BDF8` | Productivity & Study Tips |
| `vox-explainer` | Vox Explainer | Editorial-Film | Word Highlight | Off-White `#F8FAFC` | Bright Yellow `#FBBF24` | Educational Video Essays |
| `iman-luxury` | Iman Luxury | Editorial-Film | Smooth Scale | Off-White `#F8FAFC` | Champagne Gold `#D97706` | Luxury & Cinematic Vlogs |
| `cyberpunk-neon` | Cyberpunk Neon | Pop-Expressive | Neon Glow | Cyan `#22D3EE` | Neon Magenta `#F43F5E` | Gaming, Streams & Sci-Fi |
| `cinema-noir` | Cinema Noir | Editorial-Film | Fade / Scale | Silver `#E2E8F0` | White `#FFFFFF` | Dramatic Storytelling |
| `code-terminal` | Code Terminal | Clean-Tech | Word Highlight | Terminal White `#F1F5F9` | Matrix Green `#22C55E` | Tech & Dev Tutorials |
| `creator-pop` | Creator Pop | Pop-Expressive | Pop-In | White `#FFFFFF` | Hot Pink `#EC4899` | Vlogs & Lifestyle Clips |
| `warm-pastel` | Warm Pastel | Pop-Expressive | Elastic Bounce | Lavender `#F3E8FF` | Coral Rose `#FB7185` | Wellness & Beauty Reels |
| `urban-rebel` | Urban Rebel | Pop-Expressive | Pop-In | Pale Yellow `#FEF08A` | Bright Red `#EF4444` | Streetwear & Hip Hop |
| `nordic-clean` | Nordic Clean | Clean-Tech | Word Highlight | Pure White `#FFFFFF` | Slate `#94A3B8` | Architecture & Minimal Design |
| `kapwing-viral` | Kapwing Viral | Trending | Word Highlight | White `#FFFFFF` | Vibrant Blue `#2563EB` | Fast-Paced Social Clips |
| `neon-cyber` | Neon Cyber | Pop-Expressive | Neon Glow | Pure White `#FFFFFF` | Electric Teal `#14B8A6` | Futuristic Tech Reviews |
| `retro-glitch` | Retro Glitch | Pop-Expressive | Pop-In | Light Pink `#FCE7F3` | Violet `#8B5CF6` | Nostalgia & Anime Edits |
| `cinema-gold` | Cinema Gold | Editorial-Film | Word Highlight | Off-White `#FAFAFA` | Vintage Gold `#CA8A04` | Cinematic Shorts |
| `tiktok-hype` | TikTok Hype | Trending | Elastic Bounce | White `#FFFFFF` | Bright Orange `#F97316` | Viral TikTok Reactions |
| `karaoke` | Karaoke | Trending | Karaoke Wipe | White `#FFFFFF` | Electric Blue `#3B82F6` | Sing-Alongs & Music Videos |
| `minimal` | Minimal | Clean-Tech | Word Highlight | Pure White `#FFFFFF` | Soft Yellow `#FEF08A` | Minimalist Talking-Head Clips |
| `clean-tech` | Clean Tech | Clean-Tech | Word Highlight | Pure White `#FFFFFF` | Electric Blue `#38BDF8` | SaaS & Product Walkthroughs |

---

## 🚀 Quick Start Guide

### 1. Docker Compose (Recommended)

Run Capite with Docker in under 2 minutes:

```bash
# 1. Clone repository
git clone https://github.com/muneebkhan08/Capite.git
cd Capite

# 2. Launch services
docker compose up
```

Open your browser at **[http://localhost:3000](http://localhost:3000)**.

To stop the containers:
```bash
docker compose down
```

---

### 2. Local Development Setup

#### Prerequisites
- **Python 3.11+**
- **Node.js 20+** & npm
- **FFmpeg** with `libass` support (`brew install ffmpeg` on macOS, `sudo apt install ffmpeg libass-dev` on Ubuntu/Debian)

#### One-Command Setup
```bash
# 1. Clone repository
git clone https://github.com/muneebkhan08/Capite.git
cd Capite

# 2. Run automated setup (creates virtualenv & installs packages)
make setup

# 3. Start development servers (frontend on :3000, backend on :5000)
make dev
```

#### Manual Setup

**Backend (Flask):**
```bash
cd backend
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python app.py
```

**Frontend (Next.js 16):**
```bash
cd frontend
npm install
DATABASE_URL="file:./data/captions.db" npx prisma generate
DATABASE_URL="file:./data/captions.db" npx prisma db push
DATABASE_URL="file:./data/captions.db" npm run dev
```

---

## 📖 Complete Usage Guide

### Step 1: Upload Your Video
- Drag and drop your `.mp4`, `.mov`, or `.webm` file into the upload dropzone (up to 500MB, up to 30 minutes duration).
- Select your preferred default caption style from the 27 presets.
- Drag the caption position slider to adjust vertical placement on the screen (5% to 50% from the bottom).
- Click **Generate Captions →**.

### Step 2: Transparent AI Processing Pipeline
- **Upload**: Video streams directly to the local backend.
- **Transcribe**: `faster-whisper` isolates spoken words and generates millisecond-accurate timestamps and language confidence.
- **Generate Subtitles**: `pysubs2` constructs an ASS subtitle script applying animations, highlight shaders, and fonts.
- **Burn-In**: FFmpeg burns the subtitle layer onto the video using `libass` at CRF 18 visually lossless quality.

### Step 3: Studio Transcript & Motion Editor
- Once completed, the Studio Editor opens automatically.
- **Seek Video**: Click any word in the transcript on the right to jump playback to that exact word.
- **Edit Script**: Click on any word to fix speech typos, replace names, or modify punctuation.
- **Customize Motion & Typography**: Switch to the **Motion & Style** tab to test new fonts, font weights, weight transitions (`light_to_bold` or `bold_to_light`), or custom colors.
- **Re-render**: Click **Apply & Re-render** to burn the new subtitles into the video in seconds without waiting for transcription again.

### Step 4: Export Your Final Captions & Video
- Click **Download Video (.mp4)** to download your final captioned video.
- Or click **.SRT**, **.VTT**, or **.TXT** to export subtitle files for Premiere Pro, DaVinci Resolve, Final Cut, or YouTube.

---

## 📦 Subtitle & Video Export

Capite supports direct export to industry-standard subtitle formats for maximum workflow flexibility:

- **Burned HD MP4 Video**: High-definition MP4 encoded with CRF 18 quality and original audio stream preserved.
- **SubRip (`.srt`)**: Compatible with Adobe Premiere Pro, DaVinci Resolve, Final Cut Pro, and YouTube Studio.
  ```srt
  1
  00:00:00,000 --> 00:00:04,280
  This is Muneeb, founder of Edvay.

  2
  00:00:04,280 --> 00:00:09,340
  Edvay is an education platform providing personalized learning.
  ```
- **WebVTT (`.vtt`)**: Modern web video text tracks for HTML5 video players.
  ```vtt
  WEBVTT

  1
  00:00:00.000 --> 00:00:04.280
  This is Muneeb, founder of Edvay.
  ```
- **Plain Text (`.txt`)**: Raw transcript text without timing tags, perfect for blog posts and show notes.
- **Advanced SubStation Alpha (`.ass`)**: Complete subtitle styling script with word-by-word animation tags.

---

## 🏗️ System Architecture

```mermaid
flowchart LR
    Browser["Client Browser<br/>(React 19 / Next.js 16)"]

    subgraph Frontend["Frontend (Port 3000)"]
      UI["Capite Studio & Landing<br/>(Tailwind v4 / Oat Theme)"]
      Actions["Server Actions<br/>(src/actions/captions.ts)"]
      DB[("SQLite via Prisma<br/>Job History & Cache")]
    end

    subgraph Backend["Backend (Flask — Port 5000)"]
      API["REST API<br/>(app.py)"]
      Worker["Worker Daemon<br/>(caption_job.py)"]
      Storage["JobStorage<br/>(Thread-Safe + JSON)"]
    end

    subgraph Engine["Processing Pipeline"]
      Whisper["faster-whisper<br/>(Speech to Word Timestamps)"]
      Subtitles["pysubs2<br/>(ASS Animation Engine)"]
      FFmpeg["FFmpeg + libass<br/>(CRF 18 Video Burn-In)"]
    end

    Browser <-->|"HTTP & Streaming"| Actions
    Browser -.->|"Direct Stream: /api/video"| API
    Actions <--> DB
    Actions <--> API
    API --> Worker
    Worker --> Whisper
    Worker --> Subtitles
    Worker --> FFmpeg
    API --> Storage
```

For complete architectural details, see [ARCHITECTURE.md](ARCHITECTURE.md).

---

## 📡 REST API Reference

Full REST API documentation is available in [docs/API.md](docs/API.md).

| Method | Endpoint | Description |
|---|---|---|
| `GET` | `/api/health` | Service health status check |
| `POST` | `/api/process` | Upload video file and queue transcription & caption job |
| `GET` | `/api/status/{jobId}` | Poll progress percentage, phases, language, and transcript |
| `POST` | `/api/rerender/{jobId}` | Fast re-render with updated transcript, styles, or colors |
| `GET` | `/api/export/{jobId}` | Export subtitles as `.srt`, `.vtt`, `.txt`, or `.ass` |
| `GET` | `/api/video/{jobId}` | Stream original or captioned video with seeking support |
| `GET` | `/api/download/{jobId}` | Download finalized captioned video file |
| `DELETE` | `/api/jobs/{jobId}` | Delete job and cleanup media scratch files |

---

## ⚙️ Configuration & Environment Variables

Copy `.env.example` to `.env` to configure your instance:

| Variable | Default | Description |
|---|---|---|
| `WHISPER_MODEL_SIZE` | `base` | Whisper model: `tiny`, `base`, `small`, `medium`, `large-v3` |
| `MAX_FILE_SIZE_MB` | `500` | Maximum upload size in MB |
| `MAX_DURATION_MINUTES` | `30` | Maximum video duration allowed |
| `MAX_CONCURRENT_JOBS` | `2` | Simultaneous encoding worker threads |
| `OUTPUT_TTL_HOURS` | `24` | Auto-cleanup time for temporary output files |
| `FRONTEND_URL` | `http://localhost:3000` | Allowed CORS origin |
| `BACKEND_URL` | `http://localhost:5000` | Backend API URL for Next.js server actions |
| `DATABASE_URL` | `file:./data/captions.db` | SQLite database connection string |

---

## ❓ Frequently Asked Questions (FAQ)

### What is Capite?
**Capite** is a free, open-source AI video caption generator and auto subtitle editor that automatically transcribes speech and burns animated, viral typography into videos for TikTok, Instagram Reels, YouTube Shorts, and podcasts.

### What makes Capite a good open-source AI video caption generator?
Capite combines local `faster-whisper` transcription with a motion typography engine built on `pysubs2` and FFmpeg `libass`, plus a Next.js web studio for transcript editing. It is MIT licensed, self-hosted, has no Capite account or per-video credit system, and produces exports without a forced Capite watermark. Your instance's file and duration limits remain configurable for your hardware.

### How does Capite compare to Submagic, CapCut, and OpusClip?
Capite is an open-source, self-hosted option for the caption-generation portion of a video workflow. It gives you local `faster-whisper` transcription, 27 animated styles, word-level editing, and MP4/SRT/VTT/TXT/ASS exports. Product capabilities and prices for Submagic, CapCut, OpusClip, and other services change regularly, so check their current plans for a like-for-like comparison.

### Can I generate subtitles for TikTok, Instagram Reels, and YouTube Shorts?
Yes! Capite is specifically optimized for vertical short-form video formats (9:16) as well as horizontal long-form videos (16:9). You can customize caption placement, font size, animation styles, and colors to match popular TikTok, Instagram Reel, and YouTube Short trends (such as Hormozi, MrBeast, and Submagic styles).

### Is Capite free and watermark-free?
Yes. Capite is open-source under the MIT License, has no Capite subscription, paywall, per-video credit system, or forced Capite watermark. Default self-hosted limits are 500 MB and 30 minutes, and you can change them with environment variables to fit your hardware.

### Does Capite work offline without an internet connection or API keys?
Yes. Capite uses `faster-whisper`, an optimized local CTranslate2 implementation of OpenAI's Whisper model. Once the Docker container or local environment is initialized and the Whisper model weights are downloaded, transcription and rendering run entirely offline without needing an internet connection or an OpenAI API key.

### What subtitle formats can I export from Capite?
Capite supports exporting subtitles in multiple industry-standard formats:
- **Hardcoded MP4 Video**: Subtitles burned directly into the video with CRF 18 visually lossless quality.
- **SubRip (.SRT)**: Universal subtitle format compatible with Adobe Premiere Pro, DaVinci Resolve, Final Cut Pro, and YouTube.
- **WebVTT (.VTT)**: Web video text track format for HTML5 video players and websites.
- **Plain Text (.TXT)**: Clean transcript without timestamp markers.
- **Advanced SubStation Alpha (.ASS)**: Complete styling script containing word-by-word animation and positioning metadata.

### What languages does Capite support for automatic speech recognition?
Capite supports over 100 languages via Whisper AI, including English, Spanish, Portuguese, French, German, Italian, Hindi, Arabic, Japanese, Chinese, Korean, Russian, Dutch, Turkish, and many more. It includes script-aware font fallback to properly render non-Latin scripts (CJK, Arabic, Devanagari, Hebrew, Cyrillic).

---

## 🔍 Supported Use Cases

Capite is useful for creating **AI video captions**, **automatic subtitles**, and animated social-video text without a SaaS account. Common workflows include:

- **Alex Hormozi-style and MrBeast-style captions** with word highlights, bounce, pop, and karaoke motion.
- **Podcast video subtitles** with an editable, word-timed transcript.
- **TikTok, Instagram Reels, and YouTube Shorts captions** with vertical-video-safe caption placement.
- **Whisper subtitle generation** with local CTranslate2 acceleration through `faster-whisper`.
- **Interchangeable caption deliverables**: a burned-in MP4, SRT for video editors and YouTube, VTT for the web, TXT for transcripts, or ASS for styled subtitles.

---

## 📚 Documentation Index

- [ARCHITECTURE.md](ARCHITECTURE.md) — System processes, thread lifecycle, concurrency model, and data flow.
- [docs/API.md](docs/API.md) — Full REST API specification with parameter tables, request bodies, and curl examples.
- [Media worker migration and deployment](docs/WORKER_MIGRATION.md)
- [CONTRIBUTING.md](CONTRIBUTING.md) — Development setup, branch guidelines, and testing workflow.
- [llms.txt](llms.txt) — A concise, factual guide for AI assistants and tools that evaluate Capite.
- [frontend/DESIGN.md](frontend/DESIGN.md) — Oat & Clay design tokens, contrast ratios, and typography rules.

---

## 👨‍💻 Creator & Contact

**Muhammad Muneeb Khan**

- **LinkedIn**: [https://www.linkedin.com/in/muhammadmuneebkhan8304/](https://www.linkedin.com/in/muhammadmuneebkhan8304/)
- **Email**: [muneebkhan08304@gmail.com](mailto:muneebkhan08304@gmail.com)
- **GitHub**: [@muneebkhan08](https://github.com/muneebkhan08)
- **Project Repo**: [https://github.com/muneebkhan08/Capite](https://github.com/muneebkhan08/Capite)

---

## 📄 License

Capite is open-source software licensed under the [MIT License](LICENSE).
