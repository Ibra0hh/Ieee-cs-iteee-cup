# ITEEE CUP IV: question screen

Five pages for a live competition, linked in real time.

| Page | Who | What |
| --- | --- | --- |
| `var.html` | Control | Edits the questions, picks the question, slide or video on the screen. "الرجوع للفار" covers the screen with a VAR sign and uncovers it as it was |
| `judge.html` | Judge | Correct / wrong (two presses), and every question with its answer. A button in control's header shows and hides correct / wrong there too |
| `screen.html` | Audience | The question, then a green or red curtain with the right answer, and the sound |
| `sound.html` | Sound operator | Standby, then a full-screen correct / wrong and the cue; turns the audience sound on and off, as control does |
| `mc.html` | MC, on a phone | The question the audience sees, with its answer from the first moment |

**Online:** open `var.html`, press "الروابط" and send each side its link. Works from any network.

**Plan B, no internet:** two Windows laptops and one LAN cable.

1. While there is internet, [download everything as a ZIP](https://github.com/Ibra0hh/Ieee-cs-iteee-cup/archive/refs/heads/main.zip) on the control laptop and extract it. `node.exe` is inside, so nothing has to be installed.
2. Run `Plan-B.bat`. It asks once to let the other laptop through the firewall (port 5070), then opens the control page.
3. Plug the cable. The control page shows the address to type in Chrome on the other laptop.

Correct / wrong are on the control page from the start in this mode. `Plan-B-steps.txt` has the steps in Arabic. `node server.js` also works on any network, on port 5050.

**Links and questions.** The control page makes a secret key and puts it in the links it hands out; messages are encrypted with it. The pages here do nothing without that link. The cup's questions are in `questions.json` and open by themselves in the control page on any computer. They hold the whole show in order: slides, videos (`video/`), and the questions of the buzzer and the auction; an auction question carries its accepted answers in `l`, which only control, the judge and the MC see. Edits stay in the browser they were made in. To change a question everywhere, edit the file: each control page takes the change when it is reloaded, except for questions edited on that computer. Do not commit the links: whoever has one can control the screen.

**Look.** `img/` holds the slide backgrounds from the cup's deck (`bg-*` question, `ok-*` correct, `no-*` wrong, `vs-*` teams, `t-*` titles). Text is live, so every question can be edited. The deck's font, Codec Pro, is a paid face and is not here: it is used if the computer has it, otherwise Alexandria (`fonts/`, SIL Open Font License 1.1, https://fonts.google.com/specimen/Alexandria).

**Cues:** `sounds/correct.wav` and `sounds/wrong.wav`. Replace the files to change them.