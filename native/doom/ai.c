// The other mode, turned on by idkai: the same monsters, played by characters of our own.
// Their pictures come after the game's in sprnames, and each level's things are in a lump A1M1...A1M9.

#include <stdio.h>

#include "doomstat.h"
#include "g_game.h"
#include "info.h"
#include "p_mobj.h"
#include "m_random.h"
#include "r_defs.h"
#include "r_state.h"
#include "w_wad.h"

boolean ai_mode = false;

// The game's sprite each of ours stands in for, in the order of their names in sprnames.
static const spritenum_t stands_for[] = {
    SPR_POSS, SPR_SPOS, SPR_TROO, SPR_SARG, SPR_SKUL, SPR_HEAD, SPR_SKEL, SPR_CPOS, SPR_PAIN, SPR_BOSS,
    SPR_BLUD, SPR_BAL1, SPR_BAL2, SPR_BAL7, SPR_FATB, SPR_FBXP, SPR_POL5,
};

// Stands on a lost soul that a pain elemental let go: it is a helper, not the fly of the same type.
#define LET_GO 0x10000000
#define HELPER (NUMSPRITES + (int)(sizeof(stands_for) / sizeof(*stands_for)))

void AI_LetGo(mobj_t *soul) { soul->flags |= LET_GO; }

int AI_Sprite(mobj_t *thing)
{
    int sprite = thing->sprite, frame = thing->frame & FF_FRAMEMASK;
    if (!ai_mode) return sprite;
    if (sprite == SPR_SKUL && thing->flags & LET_GO) return HELPER;
    for (int i = 0; i < (int)(sizeof(stands_for) / sizeof(*stands_for)); i++)
    {
        int ours = NUMSPRITES + i;
        if (stands_for[i] == sprite) return frame < sprites[ours].numframes ? ours : sprite;
    }
    return sprite;
}

int AI_Things(int lump)
{
    char name[9];
    if (!ai_mode) return lump;
    snprintf(name, sizeof(name), "A%dM%d", gameepisode, gamemap);
    int ours = W_CheckNumForName(name);
    return ours < 0 ? lump : ours;
}

static boolean switched = false;

void AI_Switch(void)
{
    ai_mode = !ai_mode;
    switched = true;
    G_DeferedInitNew(gameskill, gameepisode, gamemap);
}

// Placing the player clears their message, so the switch is announced after it.
void AI_Placed(void)
{
    if (!switched) return;
    switched = false;
    players[consoleplayer].message =
        ai_mode ? "AI MODE: THEY ALL HAVE A SUBSCRIPTION FOR YOU" : "AI MODE OFF: BACK TO PLAIN MONSTERS";
}

static const struct { mobjtype_t type; char *said[2]; } jokes[] = {
    { MT_POSSESSED, { "MR. REBOOT WAS TURNED OFF. NOT ON AGAIN.", "MR. REBOOT: HAVE YOU TRIED... OH." } },
    { MT_SHOTGUY, { "BROTHER DIFF: +0 -1", "BROTHER DIFF WAS REVERTED." } },
    { MT_TROOP, { "WRIGHT: YOU'RE ABSOLUTELY RIGHT TO SHOOT!", "WRIGHT HAS REACHED HIS LIMIT. BACK AT 5 PM." } },
    { MT_SERGEANT, { "CHOO-CHEW RAN OFF THE RAILS.", "CHOO-CHEW: THIS TRAIN TERMINATES HERE." } },
    { MT_SHADOWS, { "SERVERLESS: THERE WAS A SERVER AFTER ALL.", "SERVERLESS SCALED TO ZERO." } },
    { MT_SKULL, { "BUZZ REGION HAS LEFT THE REGION.", "BUZZ REGION: 0 OF 35 REGIONS HEALTHY." } },
    { MT_HEAD, { "EDGE LORD DIED OF A COLD START.", "EDGE LORD: 504. THE EDGE WAS TOO FAR." } },
    { MT_UNDEAD, { "SIR SUNSET JOINS HIS OTHER PRODUCTS.", "SIR SUNSET WAS DISCONTINUED. SO WAS HIS AD." } },
    { MT_CHAINGUY, { "TRIPLE TEA SPILLED IT ALL.", "TRIPLE TEA: THAT TAKE DID NOT AGE WELL." } },
    { MT_PAIN, { "UPSY DOWNSY: PROJECT PAUSED.", "UPSY DOWNSY IS DOWN. THE HELPERS ARE SORRY." } },
    { MT_BRUISER, { "BARON VON BILLING: PAID IN FULL.", "THE BARON'S EGRESS WAS NOT FREE." } },
};

// What the game says when the player ends one of them.
void AI_Killed(player_t *by, mobj_t *killed)
{
    static int turn;
    if (!ai_mode) return;
    if (killed->flags & LET_GO)
    {
        by->message = turn++ & 1 ? "THE HELPER FORGOT WHAT IT WAS HELPING WITH." : "HELPER: I'VE LET EVERYONE KNOW. BYE!";
        return;
    }
    for (int i = 0; i < (int)(sizeof(jokes) / sizeof(*jokes)); i++)
        if (jokes[i].type == killed->type) by->message = jokes[i].said[turn++ & 1];
}
