const fs=require("fs");let t=fs.readFileSync("src/NexusAI.tsx","utf8");
const rep=(a,b)=>{if(!t.includes(a))throw new Error("missing "+a.slice(0,40));t=t.replace(a,()=>b)};
rep(`return { text: "Hello. How can I help you explore the website or answer an IT or cybersecurity question?" };`,
`return { text: "Hello! I can answer IT and cybersecurity questions or show you around the site. What would you like to start with?", suggestions: ["What can you do?", "Explore the website", "What is cybersecurity?", "What is a SIEM?"] };`);
rep(`  // Clear chat\n`,`  // Small talk and capability questions
  if (has(q, "how are you", "how r u", "whats up", "what s up", "how is it going")) {
    return { text: "Doing well, thanks for asking. Ready when you are. Want to learn something or look around the site?", suggestions: ["What can you do?", "Explore the website", "Explain the OSI model"] };
  }
  if (has(q, "who are you", "what are you", "your name", "who made you", "who built you")) {
    return { text: "I'm Nexus AI, the assistant built into this site. I answer IT, networking and cybersecurity questions and can take you to any page.", suggestions: ["What can you do?", "Explore the website"] };
  }
  if (has(q, "what can you do", "what can you talk", "what do you know", "what can i ask", "what should i ask", "help me", "what topics", "what do you cover", "what else can you") || q === "help") {
    return { text: "I can explain IT and cybersecurity topics (networking, cloud, databases, hardware, threats and defenses), show how this site works, and open any page for you. Ask in plain words, or say \\"simply\\", \\"deeper\\" or \\"example\\" after an answer to change the level. A few ideas:", suggestions: ["Explore the website", "What is cybersecurity?", "Explain the OSI model", "What is a SIEM?", "What is Docker?"] };
  }
  if (lastTopicKey && has(q, "tell me more", "more about", "what else", "anything else", "go on", "continue", "elaborate", "more info", "more detail")) {
    const topic = TOPICS.find(t => t.key === lastTopicKey);
    if (topic) return { text: topic.text + "\\n\\nWant it at a different level?", topicKey: topic.key, suggestions: ["Go deeper", "Explain simply", "Give me an example"] };
  }
  if (q === "yes" || q === "yeah" || q === "ok" || q === "okay" || q === "sure" || q === "yep") {
    return { text: "Great. What would you like to look at?", suggestions: ["Explore the website", "What is cybersecurity?", "What is Docker?"] };
  }
  if (q === "no" || q === "nope" || q === "no thanks") {
    return { text: "No problem. I am here whenever you have a question." };
  }

  // Clear chat\n`);
const i=t.indexOf("  // Fallback\n  return {");const j=t.indexOf("};\n",i)+3;
if(i<0)throw new Error("fallback");
t=t.slice(0,i)+`  // Fallback: offer the closest topics by shared words
  const words = q.split(" ").filter(w => w.length > 3);
  const near = TOPICS.filter(t => words.some(w => t.kw.some(k => k.includes(w) || (k.length > 3 && w.includes(k))))).slice(0, 3);
  if (near.length) {
    return { text: "I am not sure I caught that exactly. Did you mean one of these?", suggestions: near.map(t => "What is " + t.key.replace(/[-_]/g, " ") + "?") };
  }
  return {
    text: "I am not sure about that one. I am strongest on IT, networking, cybersecurity, cloud, databases, hardware and this website. Try rephrasing, or pick one below.",
    suggestions: ["What can you do?", "What is cybersecurity?", "Explain the OSI model", "Explore the website"],
  };
`+t.slice(j);
rep(`const FALLBACK_PREFIX = "I don't have information about that yet.";`,`const FALLBACK_PREFIX = "I am not sure";`);
fs.writeFileSync("src/NexusAI.tsx",t);
