// Helpers that make NEXUS AI sound better when it speaks: say acronyms correctly, and read a short first part of a
// long answer, then offer the rest. The chat window always shows the full text; only the spoken version is changed.

// Words that are spoken as words, not letter by letter.
const AS_WORD: Record<string, string> = {
  NEXUS: "nexus", SCADA: "skay-duh", CRISPR: "crisper", ASIC: "ay-sick", FPGA: "F P G A", SQL: "sequel", JSON: "jay-son", YAML: "yammel",
  NIST: "nist", NASA: "nasa", LORA: "low-rah", LORAWAN: "low-rah wan", SIEM: "seem", SOAR: "sore", BIOS: "bye-oss",
  NAT: "nat", ARP: "arp", LAN: "lan", WAN: "wan", MAN: "man", PAN: "pan", GAN: "gan", DOS: "dos", DDOS: "dee-dos", RAM: "ram", ROM: "rom",
  PIN: "pin", WIFI: "why-fi", ROS: "ross", CAD: "cad", MODBUS: "mod-bus", ZIGBEE: "zig-bee", ONNX: "onyx", LIDAR: "lie-dar",
  RADAR: "ray-dar", SONAR: "so-nar", LASER: "lay-zer", GNSS: "G N S S", NFC: "N F C", WEBRTC: "web R T C", OAUTH: "oh-auth",
  SAML: "sam-ul", KERBEROS: "kerberos", XSS: "X S S", CSRF: "C S R F", UEFI: "you-ee-fee", TPM: "T P M", PYTHON: "python",
  HIPAA: "hippa", GDPR: "G D P R", SOC: "S O C", EDR: "E D R", XDR: "X D R", SMR: "S M R", PUE: "P U E", AGV: "A G V", AMR: "A M R",
  UAV: "U A V", DNP3: "D N P three", MQTT: "M Q T T", RTOS: "R toss", PLC: "P L C", PLCS: "P L Cs", HMI: "H M I", HMIS: "H M Is",
  DCS: "D C S", OT: "O T", IT: "I T", ICS: "I C S", IOT: "I o T", IIOT: "I I o T", XR: "X R", VR: "V R", AR: "A R", MR: "M R",
  EV: "E V", EVS: "E Vs", AI: "A I", ML: "M L", API: "A P I", APIS: "A P Is", CPU: "C P U", GPU: "G P U", TPU: "T P U", NPU: "N P U",
  PCB: "P C B", PCR: "P C R", MRI: "M R I", DNA: "D N A", RNA: "R N A", MRNA: "messenger R N A", GPS: "G P S", LTE: "L T E",
  IEC: "I E C", ISO: "I S O", IEEE: "I triple E", VPN: "V P N", DNS: "D N S", TLS: "T L S", SSL: "S S L", SSH: "S S H", HTTP: "H T T P",
  HTTPS: "H T T P S", TCP: "T C P", UDP: "U D P", IP: "I P", OSI: "O S I", ISP: "I S P", CVE: "C V E", CVSS: "C V S S",
};

/** Make written text easier to hear: expand acronyms and units, drop symbols a voice would read badly. */
export function pronounce(text: string): string {
  let t = text
    .replace(/https?:\/\/\S+/g, "the link")
    .replace(/\bL([1-5])\b/g, "level $1")
    .replace(/\b(\d)G\b/g, (_m, d: string) => ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"][+d] + " G")
    .replace(/\b(\d)D\b/g, (_m, d: string) => ["zero", "one", "two", "three", "four", "five", "six", "seven", "eight", "nine"][+d] + " D")
    .replace(/\bIEC 62443\b/g, "I E C sixty two four forty three")
    .replace(/\bOPC UA\b/g, "O P C U A")
    .replace(/\bCRISPR-Cas9\b/g, "crisper cas nine")
    .replace(/\bmRNA\b/g, "messenger R N A")
    .replace(/\bLoRaWAN\b/g, "low-rah wan")
    .replace(/\bLoRa\b/g, "low-rah")
    .replace(/\bECG\b/g, "E C G")
    .replace(/\bSpO2\b/g, "S p O two")
    .replace(/\b(\d+(?:\.\d+)?)\s?km\b/g, "$1 kilometres")
    .replace(/\b(\d+(?:\.\d+)?)\s?nm\b/g, "$1 nanometres")
    .replace(/\b(\d+(?:\.\d+)?)\s?GHz\b/g, "$1 gigahertz")
    .replace(/\b(\d+(?:\.\d+)?)\s?MHz\b/g, "$1 megahertz")
    .replace(/\b(\d+(?:\.\d+)?)\s?kHz\b/g, "$1 kilohertz")
    .replace(/\b(\d+(?:\.\d+)?)\s?(?:Mbps)\b/g, "$1 megabits per second")
    .replace(/\b(\d+(?:\.\d+)?)\s?(?:Gbps)\b/g, "$1 gigabits per second")
    .replace(/\bV = I × R\b/g, "V equals I times R")
    .replace(/\bP = V × I\b/g, "P equals V times I")
    .replace(/&/g, " and ")
    .replace(/\s[-–—]\s/g, ", ");
  // Any other ALL-CAPS word of 2 to 6 letters: use the table, otherwise spell it out letter by letter.
  t = t.replace(/\b[A-Z][A-Za-z0-9]{1,5}\b/g, (w) => {
    const up = w.toUpperCase();
    if (AS_WORD[up] && (w === up || up === "MRNA" || up === "IOT" || up === "IIOT")) return AS_WORD[up]!;
    if (w === up && /^[A-Z]{2,5}$/.test(w)) return w.split("").join(" ");
    return w;
  });
  return t;
}

/** Split a spoken reply into a short first part and the rest. Short answers come back whole. */
export function splitForSpeech(clean: string): { first: string; rest: string } {
  const sentences = clean.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g)?.map((s) => s.trim()).filter(Boolean) ?? [clean];
  if (clean.length <= 260 || sentences.length <= 2) return { first: clean, rest: "" };
  let first = sentences[0]!;
  // add a second sentence if the first one is very short
  if (first.length < 110 && sentences[1]) first += " " + sentences[1];
  const rest = sentences.slice(first === sentences[0] ? 1 : 2).join(" ").trim();
  return { first, rest };
}

const YES = /^(yes|yeah|yep|yup|sure|ok|okay|please|go on|go ahead|continue|keep going|more|tell me more|read (it )?(all|the rest|more)|the rest|and then|carry on)$/;
export const wantsMore = (said: string) => YES.test(said.toLowerCase().replace(/[.,!?]/g, "").trim());

/** Next chunk of the remaining text (about `max` characters, ending at a sentence), and what is left after it. */
export function chunkForSpeech(text: string, max = 450): { first: string; rest: string } {
  const sentences = text.match(/[^.!?]+[.!?]+(?:\s|$)|[^.!?]+$/g)?.map((x) => x.trim()).filter(Boolean) ?? [text];
  let first = "";
  let i = 0;
  while (i < sentences.length && (first === "" || (first + " " + sentences[i]).length <= max)) { first = first ? first + " " + sentences[i] : sentences[i]!; i++; }
  return { first, rest: sentences.slice(i).join(" ").trim() };
}
