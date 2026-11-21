/** the shared header shortens a long topic in the middle, to 24 characters. */
export function shortTopic(topic: string, max = 24) {
  if (topic.length <= max) return topic
  const keep = max - 1
  const head = Math.ceil(keep / 2)
  return `${topic.slice(0, head)}…${topic.slice(topic.length - (keep - head))}`
}
