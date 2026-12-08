<div align="center">

<img src="docs/media/home.png" alt="RideTube's Home page on the iDrive screen: the rail on the left, shelves of video tiles, Continue watching first" width="820">

# RideTube

**YouTube videos on the BMW iDrive 7 head unit, played by the car itself.**<br>
An experimental, unofficial video client for the MGU, installed from the MGU Store. By default the picture shows only while the car is parked, and the sound plays on while you drive.

[![Latest release](https://img.shields.io/github/v/release/JustAnotherPU/ridetube?label=release&color=1C69D4)](https://github.com/JustAnotherPU/ridetube/releases/latest)
[![BMW iDrive 7 (MGU)](https://img.shields.io/badge/BMW-iDrive%207%20%28MGU%29-1C69D4)](#requirements)
[![MGU Store](https://img.shields.io/badge/install-MGU%20Store-555555)](#install)
[![GPL-3.0 licence](https://img.shields.io/badge/license-GPL--3.0-blue)](LICENSE)

[Install](#install) · [Features](#features) · [Settings](#settings) · [Known limits](#known-limits-and-security) · [Changelog](CHANGELOG.md) · [Write-up](https://everythingpatched.com/posts/ridetube/)

[English](README.md) · [简体中文](README.zh-CN.md)

</div>

> [!IMPORTANT]
> RideTube is free and not for commercial use. Please don't sell it, charge for installing it, or bundle it in a paid product.

> [!WARNING]
> **Experimental and unofficial.** RideTube is an unofficial client for YouTube. It is not affiliated with,
> endorsed by or sponsored by Google or YouTube. Use it at your own risk. You are responsible for following
> YouTube's Terms of Service and the laws of your country, and for using it safely: by default the picture
> shows only while the car is parked.

---

RideTube plays videos on the BMW iDrive 7 head unit (MGU), installed from the MGU Store. Everything runs on the car, over the car's own internet connection. The head unit fetches the video, decodes it on its own GPU, and plays the sound through the car's media player.

RideTube shows in English, French, Dutch, German, Spanish, Italian, Portuguese, Russian, Simplified Chinese or Korean (Language setting). Chinese translation by 小白151 (JackieZ123430). The [Chinese guide](README.zh-CN.md) includes setup, playback settings, and font coverage.

Write-up: [RideTube on Everything Patched](https://everythingpatched.com/posts/ridetube/).

## Screenshots

| | |
|---|---|
| ![Player](docs/media/player.png) | ![Podcast mode while driving](docs/media/driving.png) |
| The player, with chapters on the progress bar | While driving: the sound plays on, no picture |

Rendered on a computer with demo data (Blender open movie titles), not photographed in a car.

## Features

| Area | What you get |
| --- | --- |
| Your feeds | **Home**, **Subscriptions**, **Watch later**, **History** and your **Playlists**, once you sign in on the car with the TV device sign-in (a code to enter on your phone; RideTube never sees your password). |
| Up next | When a list runs out, the first related video plays after a 5 s countdown. The steering wheel's next button skips a segment, a video or a chapter, or goes to a related video. |
| Finding videos | Search, channel pages, chapters, the video quality and fill or fit for the picture. |
| SponsorBlock | Skip segments from [SponsorBlock](https://sponsor.ajay.app) (sponsors, self-promotion, intros and similar). |
| Sound | The sound plays through the car's own media player. |
| Driving | The picture is replaced by a podcast view (title, progress, controls) and the sound plays on. The picture comes back when the car is parked again. |
| Streaming | The head unit fetches about 2 minutes ahead of where you are, keeps that part in RAM (a few tens of MB at most) and drops what you have watched, so stopping after five minutes uses about five minutes of data. A far seek, forward or back, usually starts playing in a second or two. |
| Downloads | **Download** in the player keeps a video on the car until you remove it (press **Downloaded**). Downloads play with no internet, from **Library** on the rail or **On this car** on Home, signed in or not. One downloads at a time, never while a video plays, and only with at least 4 GB free on the head unit. |
| Auto downloads | A setting can download the 3, 5 or 10 newest Subscriptions videos by itself, only on Wi-Fi and only signed in. It is off by default. Those videos go once watched. |
| Watch history | Signed in, what you watch goes to your YouTube history, as on a TV. |
| Send logs | **Send logs to the developer** (in the menu, and on the error screen when a video fails) sends RideTube's recent service log and the health check result once, after you confirm, with the account details and the videos you watched removed. The health check lines carry no IP or MAC address, video id or title. You get a short code to add to your GitHub issue. Nothing is sent otherwise. |
| Health check | **Health check** (in the menu) checks the service and its tools, the internet connection, free space and the car's audio service, one row per check. |

Every version's changes are in the [CHANGELOG](CHANGELOG.md). The service on the car is described in [native/jap-ridetube-d/README.md](native/jap-ridetube-d/README.md), the video decoder in [native/ytdec/README.md](native/ytdec/README.md).

## Requirements

- A BMW with iDrive 7 (MGU, `ID7`) and the [MGU Store](https://github.com/robertnisipeanu/mgu-store) installed.
- The car online through the Store's uplink (`mgu-uplink`).
- Installed for you as requirements, so keep their sources in the Store: from the Store's own source, the renderer `mgu-render` 0.6.11 or newer, `mgu-deploy` 0.7.0 and `mgu-python` 1.0.2; from the Store's default `cauliflowermossgrape/idrive7-apps` source, the controller gate `mgu-inputgate` 1.0.0.

## Install

1. In the MGU Store, add the source

   ```
   JustAnotherPU/ridetube
   ```

2. Pick **Releases** when the Store asks what to follow. Type only `owner/repo`: the Store refuses a `:releases` at the end.
3. Install RideTube. The Store installs its service (`jap-ridetube-d`, the player, the yt-dlp fetcher and the video decoder) and `jap-node22`, the Node.js 22 that the service runs on, with it.

Since 0.4.0 this source carries `jap-node22` itself (the same file as `JustAnotherPU/mgu-apps` publishes), so you no longer need to add mgu-apps.

Optional, on iDrive 7: Full-width touch (`mgu-render-id7-touch`, from this source) lets RideTube use the strip at the screen's left edge where the car's back arrow usually is, for a wider rail and tiles. Without it RideTube keeps out of that strip. Health check's width row says which one you have.

## Settings

| Setting | What it does |
| --- | --- |
| Language | Auto (follows the car's language when RideTube has it, else English), English, Français, Nederlands, Deutsch, Español, Italiano, Português, Русский, 中文 or 한국어. YouTube's language and country follow the car's iDrive language setting (on Auto; the country always), so feeds and search match what the car is set to. |
| Video while driving | Off by default. Leave it off unless the car is coded for video in motion and only passengers can see the screen. Switched on, it first shows a disclaimer and counts only once you press I agree; Cancel turns it off again. You use it at your own risk: RideTube's authors are not responsible for any misuse, accident, fine or damage. It takes effect only once switched on while the car is parked: pressed while driving, the picture stays off until the next stop. |
| Fill the screen | Off by default (black bars); on, the picture is cropped to fill the screen. |
| Video quality | Auto (720p on Wi-Fi, 480p on phone data), 720p, 480p or 360p. |
| Show members-only videos | Off by default. A channel can also be hidden from its page. |
| Show Shorts | Off by default. |
| SponsorBlock | Per category: skip, show a Skip button, or off. |
| Parked: pause when the 12 V battery is under | 60, 65 (default) or 70 %, or never. |
| Sign in / Sign out | In the app's menu. |

The parked check reads the car's speed. A reading older than 5 seconds counts as driving.

## Tested on

| | |
|---|---|
| Car | BMW X5 xDrive45e (G05), iDrive 7 (MGU, ID7 HMI), firmware P18_23w44.2-1-3 |
| Internet | the Store's uplink over home Wi-Fi and an iPhone hotspot |

One car only so far. Reports from other cars are welcome in the issues.

## Known limits and security

- yt-dlp breaks now and then when YouTube changes. With "Update yt-dlp by itself" on (the default), the service fetches the newest yt-dlp release on the car, checked against the release's sha256 sums, daily and after a play fails; off, a fixed RideTube release brings a new yt-dlp (see [`native/jap-ridetube-d/README.md`, "Updating yt-dlp"](native/jap-ridetube-d/README.md#updating-yt-dlp)).
- H.264 or VP9 (profile 0), up to 720p with 30 fps preferred, decoded on the head unit's GPU. Videos offered only in other formats (AV1, HDR) do not play.
- Signing in uses the TV device sign-in that YouTube's TV apps use. The client id is read from YouTube's TV page when you sign in; RideTube ships none.
- The switch from the first seconds of sound to the full file may be heard as a short break.
- A wrong head unit clock. If the head unit's date is earlier than this release's day, the clock is wrong for sure. RideTube then skips one TLS check, the certificate's dates, so videos still play. The certificate must still come from a trusted authority and name the right host. The app warns you once, and the menu says "Wrong clock" until you set the car's date and time. The risk while it lasts: someone who holds an old, expired certificate of YouTube or another host RideTube uses, with its private key, and can reach the car's traffic, could pose as that host. Thumbnails do not show while the clock is wrong. See [`native/jap-ridetube-d/README.md`, "Security notes"](native/jap-ridetube-d/README.md#security-notes).
- RideTube's service runs as root. Its control socket is open only to the RideTube app's own user. If the service cannot read which user that is on a fresh install, the socket is open to every app until it can; see [`native/jap-ridetube-d/README.md`, "Security notes"](native/jap-ridetube-d/README.md#security-notes).

## Uninstall

1. In RideTube, **Sign out** (or later, remove "YouTube on TV" at https://myaccount.google.com/permissions): uninstalling deletes the sign-in from the car, but Google keeps the grant until it is revoked.
2. In the MGU Store, uninstall **RideTube**, then its service `jap-ridetube-d`. A bad update can be undone in the Store while the previous version is kept.

## Translations

The app's menus come in English, French, Dutch, German, Spanish, Italian, Portuguese, Russian, Simplified Chinese and Korean. Pull requests that add a language are welcome, and I will merge them. If you would rather not do it yourself, open an issue that names the language you want.

How to add one, and how to build and test RideTube on a computer: [docs/DEVELOPMENT.md](docs/DEVELOPMENT.md).

## Contributors

Thanks to everyone whose code is in RideTube:

- @cars-done: your playlists on the rail, Cyrillic text, touch seeking, the video's title and picture on the cluster and the media screen, the steering wheel's next and previous buttons, and Repeat.
- @alexarghir98: Romanian ș ț, and accented letters the fonts lack drawn as their base letter.
- @marilykinson-glitch: the History and Liked feeds, related videos, the Shorts handling, the dropout recovery and the command-sequence tests, from their fork.
- @JackieZ123430 (小白151): the Simplified Chinese translation.
- @Asksket: Close ends the video and goes back to the list.
- @istt1899: the HTTP and SOCKS5 tunnels used for the MGU Store's proxy, from their fork.
- @7amoody1985: streaming the playing video in a window that follows playback, and seeks and resumes that start where you are, from #20.
- @jaimeen77-cmyk: the Korean translation, the Hangul font, and Korean text on the car's GPU (#28).
- @robertnisipeanu: the volume pill on the car's 0 to 100 scale (#27).

## License

GPL-3.0-or-later, Copyright (c) 2026 JustAnotherPU ([LICENSE](LICENSE)). Parts come from others under their own licences (the app kit: MIT; parts of `native/ytdec`: GPL-3.0-or-later; yt-dlp: Unlicense, fetched at build time; SponsorBlock data: CC BY-NC-SA 4.0): see [THIRD_PARTY_LICENSES](THIRD_PARTY_LICENSES).

The code is GPL-3.0-or-later. Separately from the licence, it is the author's wish that RideTube stays free and is not used commercially: please don't sell it, charge for installing it, or bundle it in a paid product.
