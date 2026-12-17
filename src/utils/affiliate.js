// Shopee ID: 13368780037 (direct Shopee affiliate, for all shopee.ph links)
// Codashop ID: clo0kym (Involve Asia tracking, works for ALL Codashop games)

export const SHOPEE_ID = "13368780037";
export const CODASHOP_ID = "clo0kym";

export const GAME_LIST = [
  "mobile-legends",
  "valorant",
  "genshin-impact",
  "roblox",
  "free-fire",
  "honkai-star-rail",
  "call-of-duty-mobile",
];

export function formatGameName(slug) {
  const names = {
    "mobile-legends": "Mobile Legends",
    "valorant": "Valorant",
    "genshin-impact": "Genshin Impact",
    "roblox": "Roblox",
    "free-fire": "Free Fire",
    "honkai-star-rail": "Honkai Star Rail",
    "call-of-duty-mobile": "Call of Duty Mobile",
  };
  return names[slug] || slug;
}

export function convertLink(userLink, posterId) {
  const link = (userLink || "").trim();
  if (link.toLowerCase().includes("shopee.ph")) {
    const base = link.split("?")[0];
    return `${base}?affiliate_id=${SHOPEE_ID}&sub_id=${posterId}`;
  } else if (link.toLowerCase().includes("codashop.com")) {
    return `https://invl.me/${CODASHOP_ID}?sub_id=${posterId}&deep_link=${encodeURIComponent(link)}`;
  } else {
    throw new Error("Only shopee.ph and codashop.com links are allowed");
  }
}

export function getGameLink(slug, posterId) {
  const codashopSlug = {
    roblox: "roblox-gift-cards",
    "free-fire": "garena-free-fire-ph",
    "call-of-duty-mobile": "call-of-duty-mobile-shells-voucher",
  }[slug] || slug;
  const gameUrl = `https://www.codashop.com/en-ph/${codashopSlug}`;
  return `https://invl.me/${CODASHOP_ID}?sub_id=${posterId}&deep_link=${encodeURIComponent(gameUrl)}`;
}

export const AffiliateConverter = {
  SHOPEE_ID,
  CODASHOP_ID,
  GAME_LIST,
  formatGameName,
  convertLink,
  getGameLink,
};

export default AffiliateConverter;
