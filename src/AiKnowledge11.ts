// Site topics added after the Digital Assistant voices, the chat voices and the self-playing games were built.
// Plain facts about this website only, so they keep their phrases.

import { type Know } from "./AiKnowledge";

const k = (key: string, kw: string[], text: string, next?: string[]): Know => ({ key, kw, text, next });

export const KNOW_MORE11: Know[] = [
  k("digital assistant characters", ["zyra", "who is zyra", "david character", "who is david", "digital assistant characters", "assistant characters", "choose a character", "revon character", "which characters", "avatar characters", "digital person characters"],
    "The Digital Assistant page has three characters you can talk to. Zyra is a cyber guide with a glowing visor, David is a security analyst in cyber armor, and Revon is the site's founder in cyber armor. Each one breathes, leans, nods and shrugs while it talks, and its mouth moves with the voice. You can also upload your own photo instead. These are animated pictures, not full 3D bodies.",
    ["How do I use my own photo?", "Can I change the voice?", "Take me to the Digital Assistant"]),
  k("digital assistant voices", ["change the voice", "change voice", "digital assistant voice", "assistant voice", "zyra's voice", "david's voice", "revon's voice", "choose a voice", "which voices", "available voices", "voice menu", "test this voice", "voice list", "pick a voice", "different voice"],
    "On the Digital Assistant page the Voice list shows the voices for the character you picked. Zyra offers Zyra's voice and Revon's voice, David offers David's voice and Revon's voice, and Revon offers Revon's voice. Press Test this voice to hear it. The voices come from the site's own server, which has a small monthly allowance. If the allowance runs out or the server is off, the browser's built-in voice speaks instead.",
    ["What characters are there?", "Why does it use a different voice?", "Take me to the Digital Assistant"]),
  k("chat voices", ["chat voice", "your voice", "nexus ai voice", "change your voice", "change nexus voice", "chat box voice", "voice in the chat", "chat voices", "which voice do you use", "what voice do you have", "voice responses", "turn on voice", "speak your answers", "read answers aloud", "talk back"],
    "I can read my answers aloud. Press the speaker button next to the message box to turn voice replies on, and use the person button beside it to choose between Zyra's voice (the default), David's voice and Revon's voice. Long answers are read in parts, and I ask Want me to keep going? so you can say yes or more. The microphone button lets you speak your question, and Stop speaking ends a reply.",
    ["How do I use the microphone?", "What characters are there?", "Take me to the Digital Assistant"]),
  k("revon pronunciation", ["how do you pronounce revon", "pronounce revon", "revon pronunciation", "how to say revon", "say revon", "pronunciation of revon", "revon say", "how is revon said"],
    "Revon is pronounced Rayvon. The voices on this site say it that way, even though the name is spelled Revon on screen.",
    ["Who built this site?", "What characters are there?"]),
  k("games that play themselves", ["games play themselves", "game demo", "ai demo", "demo mode", "game plays itself", "play it yourself", "watch the game", "auto play", "autoplay", "games are playing", "computer is playing", "why is the game moving", "game sound off", "turn game sound on", "game sound", "sound in the games", "mute the game", "unmute the game"],
    "Threat Radar, Fortress and Outbreak play themselves when their page opens, so you can watch how they work. The demo is silent. The bar under the game shows AI DEMO with a Sound button to turn the demo sound on or off and a Play it yourself button that starts a real game with your own controls. Demos never change your saved best scores.",
    ["What is Threat Radar?", "How do I play Fortress?", "What is Outbreak?"]),
  k("make wifi safer", ["make my wifi safer", "make wifi safer", "make my wifi more secure", "secure my wifi", "secure my wi-fi", "make my wi-fi safer", "wifi security tips", "improve wifi security", "harden my wifi", "protect my wifi", "wifi password tips", "lock down my wifi"],
    "To make your Wi-Fi safer: use WPA3 (or WPA2 with AES) and a long, unique Wi-Fi password, change the router's admin login from the default, keep the router firmware updated, turn off WPS and remote administration, put guests and smart devices on a separate guest network, and check the list of connected devices now and then.",
    ["How do I secure my home router?", "Is public Wi-Fi safe?", "What is WPA3?"]),
];
