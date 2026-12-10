// Voice and typed commands for the Network Operations page, such as "open the queues tab", "show critical events"
// or "what is the threat level?". NEXUS AI parses the sentence here and the NOC page carries it out through a
// window event, so the two files do not need to import each other.

export type NocTab = "overview" | "traffic" | "security" | "topology" | "threats" | "tickets" | "queues" | "inventory" | "admin";
export type NocAsk = "level" | "summary" | "alerts" | "tickets" | "devices" | "queues";
export type NocCmd =
  | { kind: "tab"; tab: NocTab }
  | { kind: "events"; level?: number | null; status?: string; q?: string; clear?: boolean }
  | { kind: "ask"; what: NocAsk; n?: number };

export const NOC_EVENT = "nexus-noc";

const TAB_WORDS: [NocTab, RegExp][] = [
  ["overview", /\b(overview|home|dashboard|summary page)\b/], ["traffic", /\b(traffic|connections?|bandwidth)\b/], ["security", /\b(security|firewall|listening ports?|blocklist)\b/],
  ["topology", /\b(topology|map|globe|network map)\b/], ["threats", /\b(threats?|events?|alerts?)\b/], ["tickets", /\b(tickets?|incidents?|cases?)\b/],
  ["queues", /\b(queues?|jobs?|workers?|error queue)\b/], ["inventory", /\b(inventory|devices?|assets?)\b/], ["admin", /\b(admin|administration|database)\b/],
];

const NUM: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, "1": 1, "2": 2, "3": 3, "4": 4, "5": 5 };
const LEVEL_NAME: Record<string, number> = { minuscule: 1, low: 2, moderate: 3, medium: 3, high: 4, critical: 5 };

const num = (s: string | undefined) => (s ? NUM[s] ?? null : null);
const words = (n: number) => n;

/** Turn a sentence into a Network Operations command, or null if it is not one. */
export function parseNocCommand(raw: string): NocCmd | null {
  const t = " " + raw.toLowerCase().replace(/[^\w\s]/g, " ").replace(/\s+/g, " ").trim() + " ";

  // questions about what is on screen
  if (/\b(what is|what s|whats|how is|tell me|read me|read out|give me)\b.*\b(threat level|top level|overall level|network level)\b/.test(t) || /\bthreat level right now\b/.test(t)) return { kind: "ask", what: "level" };
  const top = /\b(top|first|latest|newest|worst|biggest|highest)\s*(one|two|three|four|five|1|2|3|4|5)?\s*(alerts?|events?|threats?|issues?|incidents?|problems?)\b/.exec(t) ?? /\b(read|tell|list|give)\b.*\b(alerts?|events?|threats?|problems)\b/.exec(t);
  if (top && /\b(read|tell|list|give|what|show|any|top|worst|latest)\b/.test(t) && !/\b(filter|only|just)\b/.test(t)) {
    const n = /\b(one|two|three|four|five|[1-5])\b/.exec(t);
    return { kind: "ask", what: "alerts", n: num(n?.[1]) ?? 3 };
  }
  if (/\bhow many\b.*\b(tickets?|incidents?|cases?)\b/.test(t) || /\b(ticket|incident)s? (summary|status|count)\b/.test(t)) return { kind: "ask", what: "tickets" };
  if (/\bhow many\b.*\b(devices?|assets?)\b|\b(devices?|assets?) (online|offline|status)\b|\bwhich devices (are )?(offline|down)\b/.test(t)) return { kind: "ask", what: "devices" };
  if (/\bhow many\b.*\b(jobs?|queued|queue)\b|\bqueue (status|summary|depth)\b|\bany (failed|stuck) jobs\b/.test(t)) return { kind: "ask", what: "queues" };
  if (/\b(summary|summarize|summarise|status report|status update|how is the network|how s the network|what s happening|what is happening|network status|overview of the network)\b/.test(t)) return { kind: "ask", what: "summary" };

  // event filters (these open the Threats tab)
  const lv = /\blevel\s*(one|two|three|four|five|[1-5])\b|\bl\s*([1-5])\b/.exec(t);
  const lvName = /\b(minuscule|low|moderate|medium|high|critical)\b(?:\s+(?:level|severity|priority))?\s*(events?|alerts?|threats?)?/.exec(t);
  const filterCue = /\b(show|filter|only|just|list|display|find|search|look for|focus on|narrow)\b/.test(t);
  if (/\b(clear|reset|remove|drop)\b.*\b(filters?|search)\b|\b(show|see) (me )?(all|everything)\b.*\b(events?|alerts?|threats?)\b/.test(t)) return { kind: "events", clear: true };
  if (filterCue && (lv || (lvName && /events?|alerts?|threats?|level|severity/.test(t)))) {
    const level = lv ? num(lv[1] ?? lv[2]) : LEVEL_NAME[lvName![1]!] ?? null;
    const status = /\bresolved\b/.test(t) && !/\bunresolved\b/.test(t) ? "resolved" : /\b(open only|just open|only open)\b/.test(t) ? "open" : /\b(all statuses|including resolved)\b/.test(t) ? "all" : undefined;
    return { kind: "events", level, status };
  }
  const srch = /\b(search|find|look)\b(?: for| up)?\s+(.{2,40}?)(?: events?| alerts?| in (?:the )?(?:threats|events))?\s*$/.exec(t);
  if (srch && /\b(events?|alerts?|threats?)\b/.test(t) && !/\btab\b/.test(t)) return { kind: "events", q: srch[2]!.trim() };
  if (/\b(show|filter)\b.*\b(unresolved|open)\b.*\b(events?|alerts?|threats?)\b/.test(t)) return { kind: "events", status: "unresolved" };
  if (/\b(show|filter)\b.*\bresolved\b.*\b(events?|alerts?|threats?)\b/.test(t)) return { kind: "events", status: "resolved" };

  // open a tab
  if (/\b(open|show|go to|take me to|switch to|bring up|view)\b/.test(t) && /\b(tab|page|view|section|screen|panel)\b|\b(the )?(overview|traffic|security|topology|threats|tickets|queues|inventory|admin)\b/.test(t)) {
    for (const [tab, re] of TAB_WORDS) if (re.test(t)) return { kind: "tab", tab };
  }
  void words;
  return null;
}

export type NocReply = (text: string) => void;
/** Send a command to the Network Operations page. Resolves with a sentence to say, or null when that page is not open. */
export function sendNocCommand(cmd: NocCmd): Promise<string | null> {
  return new Promise((resolve) => {
    let done = false;
    const reply: NocReply = (text) => { if (!done) { done = true; resolve(text); } };
    window.dispatchEvent(new CustomEvent(NOC_EVENT, { detail: { cmd, reply } }));
    setTimeout(() => { if (!done) { done = true; resolve(null); } }, 1500);
  });
}
