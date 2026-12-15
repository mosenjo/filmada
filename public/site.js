const menu = document.querySelector(".menu");
const links = document.querySelector("#navlinks");
if (menu && links) menu.addEventListener("click", () => {
  const open = menu.getAttribute("aria-expanded") === "true";
  menu.setAttribute("aria-expanded", String(!open));
  links.classList.toggle("open", !open);
});

const footerInner = document.querySelector("footer .footer");
if (footerInner && !footerInner.querySelector("[data-maker-credit]")) {
  const language = document.documentElement.lang === "fr" ? "fr" : "en";
  const credit = document.createElement("p");
  const link = document.createElement("a");

  credit.className = "maker-credit";
  credit.setAttribute("data-maker-credit", "");
  credit.append(document.createTextNode(language === "fr" ? "Confectionné avec ❤️ par " : "Made with ❤️ by "));

  link.href = "https://mosenjo.com";
  link.rel = "author";
  link.textContent = "Mose Njo";
  credit.appendChild(link);
  footerInner.appendChild(credit);
}

const filterRoot = document.querySelector("[data-filter-root]");
if (filterRoot) {
  const search = filterRoot.querySelector("[data-filter-search]");
  const role = filterRoot.querySelector("[data-filter-role]");
  const cards = [...filterRoot.querySelectorAll("[data-filter-card]")];
  const count = filterRoot.querySelector("[data-result-count]");
  const empty = filterRoot.querySelector("[data-filter-empty]");
  const letterButtons = [...filterRoot.querySelectorAll("[data-filter-letter]")];
  let activeLetter = "";

  const update = () => {
    const query = search.value.trim().toLowerCase();
    const selectedRole = role.value;
    let visible = 0;
    for (const card of cards) {
      const textMatches = !query || `${card.dataset.name} ${card.dataset.roles} ${card.textContent.toLowerCase()}`.includes(query);
      const roleMatches = !selectedRole || card.dataset.roles.split("|").includes(selectedRole);
      const letterMatches = !activeLetter || card.dataset.letter === activeLetter;
      const show = textMatches && roleMatches && letterMatches;
      card.hidden = !show;
      if (show) visible += 1;
    }
    count.textContent = String(visible);
    empty.hidden = visible !== 0;
  };

  search.addEventListener("input", update);
  role.addEventListener("change", update);
  for (const button of letterButtons) button.addEventListener("click", () => {
    activeLetter = button.dataset.filterLetter;
    for (const item of letterButtons) item.setAttribute("aria-pressed", String(item === button));
    update();
  });
}


const lang = document.documentElement.lang === "fr" ? "fr" : "en";
const contributionForm = document.querySelector("[data-contribution-form]");
const detailMatch = location.pathname.match(/^\/(?:en\/)?(people|films)\/([a-z0-9-]+)\/$/);
if (detailMatch) {
  const article = document.querySelector("article.detail");
  if (article) {
    const link = document.createElement("a");
    link.className = "button";
    link.textContent = lang === "fr" ? "Proposer une correction" : "Suggest a correction";
    const url = new URL(lang === "fr" ? "/contribute/" : "/en/contribute/", location.origin);
    url.searchParams.set("record", location.pathname);
    url.searchParams.set("subject", article.querySelector("h1")?.textContent || "");
    link.href = url.href;
    article.append(link);
  }
}
if (contributionForm) {
  const endpoint = "https://contributions.filmada.org";
  const button = contributionForm.querySelector('button[type="submit"]');
  const status = contributionForm.querySelector("[data-form-status]");
  const message = (fr,en) => { status.textContent = lang === "fr" ? fr : en; };
  const params = new URLSearchParams(location.search);
  const record = params.get("record") || "";
  if (/^\/(?:en\/)?(people|films)\/[a-z0-9-]+\/$/.test(record)) {
    contributionForm.elements.subject.value = (params.get("subject") || "").slice(0,200);
    contributionForm.elements.type.selectedIndex = record.includes("/people/") ? 1 : 2;
  }
  let widget, busy = false, initialChallenge = true;
  message("Chargement de la vérification…","Loading verification…");
  (async () => {
    try {
      const config = await fetch(endpoint + "/config", {credentials:"omit"});
      if (!config.ok) throw Error("config");
      const {sitekey} = await config.json();
      if (!sitekey) throw Error("sitekey");
      await new Promise((resolve,reject) => {
        const script = document.createElement("script");
        script.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit";
        script.onload = resolve; script.onerror = reject; document.head.append(script);
      });
      widget = window.turnstile.render(contributionForm.querySelector("[data-challenge]"), {
        sitekey, action:"contribute", language:lang,
        callback:() => { if (!busy) button.disabled=false; if (initialChallenge) { initialChallenge=false; message("",""); } },
        "expired-callback":() => {button.disabled=true;},
        "error-callback":() => {button.disabled=true; message("Vérification indisponible. Réessayez.","Verification unavailable. Please retry.");}
      });
    } catch { message("Les contributions sont momentanément indisponibles. Réessayez plus tard.","Contributions are temporarily unavailable. Please try again later."); }
  })();
  contributionForm.addEventListener("submit", async event => {
    event.preventDefault();
    if (busy || button.disabled || !contributionForm.reportValidity()) return;
    busy=true;button.disabled=true;
    const v = new FormData(contributionForm);
    const type = ["","person","film","organisation","opportunity","history","other"][contributionForm.elements.type.selectedIndex];
    const data = {type, subject:v.get("subject"), details:v.get("details"), sources:v.get("sources"), consent:v.has("consent"), token:v.get("cf-turnstile-response"), language:lang, record};
    try {
      const response=await fetch(endpoint+"/submit",{method:"POST",credentials:"omit",headers:{"Content-Type":"application/json"},body:JSON.stringify(data)});
      if (!response.ok) throw Error("submit");
      const result=await response.json();
      if (!result.id) throw Error("receipt");
      contributionForm.reset();
      message("Contribution reçue. Référence : "+result.id,"Contribution received. Reference: "+result.id);
    } catch { message("Envoi non confirmé. Vos champs sont conservés ; réessayez.","Submission not confirmed. Your fields have been preserved; please retry."); }
    finally { busy=false; if(widget!==undefined) window.turnstile.reset(widget); }
  });
}
