export type ParsedLink = { ok: true; videoId: string } | { ok: false; reason: string };

const HOSTS = new Set(["youtube.com", "www.youtube.com", "m.youtube.com"]);

export function isVideoId(value: string): boolean {
  return /^[A-Za-z0-9_-]{11}$/.test(value);
}

/** 영상 한 편을 가리키는 링크만 받는다. 서버는 이 링크로 유튜브에 접속하지 않는다. */
export function parseYouTubeLink(input: string): ParsedLink {
  const text = input.trim();
  if (!text) return refuse("유튜브 영상 링크를 넣어 주세요.");

  let url: URL;
  try {
    url = new URL(/^[a-z]+:\/\//i.test(text) ? text : `https://${text}`);
  } catch {
    return refuse("유튜브 영상 링크가 아닙니다.");
  }

  const host = url.hostname.toLowerCase();
  const [first = "", second = ""] = url.pathname.split("/").filter(Boolean);

  let id = "";
  if (host === "youtu.be") {
    id = first;
  } else if (HOSTS.has(host)) {
    if (first === "watch") id = url.searchParams.get("v") ?? "";
    else if (first === "shorts" || first === "live") id = second;
    else if (first === "playlist") return refuse("재생목록 링크는 받지 않습니다. 영상 한 편의 링크를 넣어 주세요.");
    else if (first.startsWith("@") || ["channel", "c", "user"].includes(first)) {
      return refuse("채널 링크는 받지 않습니다. 영상 한 편의 링크를 넣어 주세요.");
    }
  } else {
    return refuse("유튜브 영상 링크가 아닙니다.");
  }

  return isVideoId(id)
    ? { ok: true, videoId: id }
    : refuse("영상 링크가 아닙니다. 영상 한 편의 링크를 넣어 주세요.");
}

function refuse(reason: string): ParsedLink {
  return { ok: false, reason };
}
