package com.rdosio.crushcounter

import android.net.Uri

// Shopee: Check affiliate.shopee.ph > Conversion > filter sub_id = poster_id
// Codashop: Involve Asia > Reports > sub_id = poster_id
// After conversion, give coins to poster_id user

object AffiliateConverter {
    const val SHOPEE_ID = "13368780037"
    const val CODASHOP_ID = "clo0kym"

    val GAME_SLUGS = listOf(
        "mobile-legends",
        "valorant",
        "genshin-impact",
        "roblox",
        "free-fire",
        "honkai-star-rail",
        "call-of-duty-mobile",
        "league-of-legends-wild-rift"
    )

    fun convert(userLink: String, posterId: String): String {
        val link = userLink.trim()
        return when {
            link.contains("shopee.ph", ignoreCase = true) -> {
                val base = link.substringBefore("?")
                "$base?affiliate_id=$SHOPEE_ID&sub_id=$posterId"
            }
            link.contains("codashop.com", ignoreCase = true) -> {
                "https://invl.me/$CODASHOP_ID?sub_id=$posterId&deep_link=${Uri.encode(link)}"
            }
            else -> throw IllegalArgumentException("Only shopee.ph and codashop.com allowed")
        }
    }

    fun getGameLink(gameSlug: String, posterId: String): String {
        val gameUrl = "https://www.codashop.com/en-ph/$gameSlug"
        return "https://invl.me/$CODASHOP_ID?sub_id=$posterId&deep_link=${Uri.encode(gameUrl)}"
    }
}
