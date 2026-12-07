// This bridge is inlined into each template so exported HTML still works on its own.
function createMuseumHost(tier, embedded) {
  const params = new URLSearchParams(location.search);
  const slug = params.get("slug");
  const framed = parent !== window && location.origin !== "null";
  const demo = slug === null && params.get("demo") === "1";
  const preview = slug === null && !demo && framed && (!embedded || params.get("preview") === "1");
  const isolated = slug !== null || demo || preview || embedded?.giftMode === true;
  let latest = null, latestStudio = null, onDraft = null, onStudio = null, firstDraft;
  const initialDraft = new Promise(resolve => { firstDraft = resolve; });

  if (preview) {
    window.addEventListener("message", event => {
      if (event.source !== parent || event.origin !== location.origin) return;
      if (event.data?.type === "lamour-studio") {
        latestStudio = event.data;
        if (onStudio) onStudio(event.data);
        return;
      }
      if (event.data?.type !== "lamour-data") return;
      const draft = event.data.data;
      if (!matchesMuseumContract(draft) || draft.tier !== tier) return;
      latest = draft;
      firstDraft(draft);
      if (onDraft) onDraft(draft);
    });
    parent.postMessage({ type: "lamour-ready", tier }, location.origin);
  }

  if (demo) {
    const link = document.createElement("a");
    link.className = "lamour-demo-link";
    link.href = "/create?tier=" + tier;
    link.target = "_top";
    link.textContent = "Туршилтын хувилбар — Өөрийнхийгөө бүтээх →";
    document.body.append(link);

    if (!framed) {
      const back = document.createElement("a");
      back.className = "lamour-demo-back";
      back.href = "/";
      back.target = "_top";
      back.textContent = "← Нүүр хуудас";
      document.body.append(back);
    }
  }

  const lock = gift => document.documentElement.toggleAttribute("data-lamour-locked", isolated || gift === true);
  lock(embedded?.giftMode);

  return {
    isolated,
    embeddedGift: slug === null && !demo && !preview && embedded?.giftMode === true,
    locked: () => document.documentElement.hasAttribute("data-lamour-locked"),
    lock,
    async initial() {
      if (slug === null) {
        if (preview && params.get("preview") === "1") return initialDraft;
        return preview ? latest : null;
      }
      if (!isGiftSlug(slug)) throw new Error("Бэлгийн холбоосын хаяг буруу байна.");
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 15000);
      let data;
      try {
        const response = await fetch("/api/museum?slug=" + encodeURIComponent(slug), {
          headers: { Accept: "application/json" }, cache: "no-store", signal: controller.signal
        });
        if (response.ok) data = await response.json();
      } catch {
        throw new Error("Музейтэй холбогдож чадсангүй. Холболтоо шалгаад дахин нээгээрэй.");
      } finally {
        clearTimeout(timer);
      }
      if (!matchesMuseumContract(data) || data.slug !== slug || data.tier !== tier) {
        throw new Error("Энэ холбоосоор нээгдэх музей олдсонгүй.");
      }
      return { ...data, giftMode: true };
    },
    listen(handler) {
      onDraft = handler;
      if (latest) handler(latest);
    },
    onStudio(handler) {
      onStudio = handler;
      if (latestStudio) handler(latestStudio);
    }
  };
}
