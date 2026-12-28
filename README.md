# ITEEE CUP IV: question screen

Four pages for a live competition, linked in real time.

| Page | Who | What |
| --- | --- | --- |
| `var.html` | Control | Edits the questions, picks what is on the screen, presses correct / wrong |
| `screen.html` | Audience | The question, then a green or red curtain with the right answer, and the sound |
| `sound.html` | Sound operator | Standby, then a full-screen correct / wrong and the cue; turns the audience sound on and off, as control does |
| `mc.html` | MC, on a phone | The question the audience sees, with its answer from the first moment |

**Online:** open `var.html`, press "الروابط" and send each side its link. Works from any network.

**Offline:** `node server.js` (or `start.bat`), open `http://localhost:5050/var` and hand out the links it shows on the same Wi-Fi.

**Links and questions.** The control page makes a secret key and puts it in the links it hands out; messages are encrypted with it. The pages here do nothing without that link. The cup's questions are in `questions.json` and open by themselves in the control page on any computer. They cover the buzzer and the auction; an auction question carries its accepted answers in `l`, which only control and the MC see. Edits stay in the browser they were made in. To change a question everywhere, edit the file: each control page takes the change when it is reloaded, except for questions edited on that computer. Do not commit the links: whoever has one can control the screen.

**Look.** `img/` holds the slide backgrounds from the cup's deck (`bg-*` question, `ok-*` correct, `no-*` wrong, `vs-*` teams, `t-*` titles). Text is live, so every question can be edited. The deck's font, Codec Pro, is a paid face and is not here: it is used if the computer has it, otherwise Alexandria (`fonts/`, SIL Open Font License 1.1, https://fonts.google.com/specimen/Alexandria).

**Custom cues:** add `sounds/correct.mp3` and `sounds/wrong.mp3`.