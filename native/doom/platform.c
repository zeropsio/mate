// SPDX-License-Identifier: GPL-2.0-or-later
// doomgeneric's platform for a browser page: the page gives the clock and the keys and takes the
// picture, the sound effects and the music.

#include <emscripten.h>
#include <math.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#include "SDL_mixer.h"
#include "d_event.h"
#include "d_loop.h"
#include "doomgeneric.h"
#include "doomstat.h"
#include "g_game.h"
#include "i_sound.h"
#include "m_controls.h"
#include "m_misc.h"
#include "p_local.h"
#include "r_state.h"
#include "s_sound.h"
#include "w_wad.h"
#include "z_zone.h"

EM_JS(void, page_picture, (const uint32_t *pixels, int length, uint32_t at),
      { Module.onPicture(HEAPU8.subarray(pixels, pixels + length), at); });
EM_JS(void, page_sound, (int lump, const uint8_t *samples, int length, int rate, int channel, int volume, int separation),
      { Module.onSound(lump, HEAPU8.subarray(samples, samples + length), rate, channel, volume, separation); });
EM_JS(void, page_sound_params, (int channel, int volume, int separation),
      { Module.onSoundParams(channel, volume, separation); });
EM_JS(void, page_sound_stop, (int channel), { Module.onSoundStop(channel); });
EM_JS(int, page_sound_plays, (int channel), { return Module.soundPlays(channel) ? 1 : 0; });

// The page's clock. A wait inside the game moves it on, and the page lets real time catch up.

static uint32_t now_ms = 1;

uint32_t DG_GetTicksMs(void) { return now_ms; }
void DG_SleepMs(uint32_t ms) { now_ms += ms; }

// Keys and the mouse

#define KEY_QUEUE 64
static uint16_t key_queue[KEY_QUEUE];
static int key_count;

// The platform posts its own events, once for each tic.
int DG_GetKey(int *pressed, unsigned char *key) { return 0; }

EMSCRIPTEN_KEEPALIVE void game_key(int pressed, int key)
{
    if (key_count < KEY_QUEUE) key_queue[key_count++] = (pressed ? 0x100 : 0) | (key & 0xff);
}

// A key pressed and let go within one tic is let go in the next one, or the game would not see it.
static void Post_Keys(void)
{
    boolean fresh[256] = {false};
    int sent = 0;
    for (; sent < key_count; ++sent)
    {
        int key = key_queue[sent] & 0xff;
        boolean pressed = key_queue[sent] >> 8;
        if (fresh[key] && !pressed) break;
        fresh[key] = pressed;
        event_t event = {pressed ? ev_keydown : ev_keyup, key, pressed ? key : 0, 0, 0};
        D_PostEvent(&event);
    }
    key_count -= sent;
    memmove(key_queue, key_queue + sent, key_count * sizeof *key_queue);
}

// A letter of a cheat, which presses no key: D would also step aside.
EMSCRIPTEN_KEEPALIVE void game_type(int letter)
{
    event_t event = {ev_keydown, 0, letter, 0, 0};
    D_PostEvent(&event);
}

// The engine turns by 1/8192 of a circle for one step of its mouse.
#define STEPS_AROUND 8192
#define MOST_STEPS 4000

static double steps_waiting;
static angle_t turned_by_mouse;

static boolean Turns(void)
{
    return gamestate == GS_LEVEL && !paused && !menuactive
        && players[consoleplayer].playerstate == PST_LIVE;
}

EMSCRIPTEN_KEEPALIVE void game_turn(double circles)
{
    if (Turns()) steps_waiting += circles * STEPS_AROUND;
}

static void Post_Turn(void)
{
    if (!Turns()) steps_waiting = 0;
    int steps = (int)fmax(-MOST_STEPS, fmin(MOST_STEPS, trunc(steps_waiting)));
    steps_waiting -= steps;
    turned_by_mouse = -(angle_t)(steps * 8) << 16;
    event_t turn = {ev_mouse, 0, steps, 0, 0};
    if (steps != 0) D_PostEvent(&turn);
}

// Between two tics everything that moves is shown on its way, and the mouse's turn at once.

#define SEEN_THINGS 4096
#define FARTHEST_STEP (64 * FRACUNIT)

typedef struct { mobj_t *thing; fixed_t x, y, z, now_x, now_y, now_z; } place_t;
typedef struct { fixed_t floor, ceiling, now_floor, now_ceiling; } heights_t;

static place_t places[SEEN_THINGS];
static heights_t *heights;
static int heights_room;
static int seen_leveltime = -1;
static mobj_t *seen_player;
static fixed_t seen_viewz, now_viewz;
static angle_t seen_angle, now_angle;
static fixed_t seen_gun[NUMPSPRITES][2], now_gun[NUMPSPRITES][2];

static place_t *Place_Of(mobj_t *thing)
{
    unsigned int slot = ((uintptr_t)thing >> 3) * 2654435761u >> 20;
    for (int i = 0; i < 16; ++i)
    {
        place_t *place = &places[(slot + i) % SEEN_THINGS];
        if (place->thing == thing || place->thing == NULL) return place;
    }
    return NULL;
}

#define EACH_THING(thinker) \
    for (thinker_t *thinker = thinkercap.next; thinker != &thinkercap; thinker = thinker->next) \
        if (thinker->function.acp1 == (actionf_p1)P_MobjThinker)

static void See_Level(void)
{
    player_t *player = &players[consoleplayer];
    seen_leveltime = -1;
    if (gamestate != GS_LEVEL || player->mo == NULL) return;
    memset(places, 0, sizeof(places));
    EACH_THING(thinker)
    {
        mobj_t *thing = (mobj_t *)thinker;
        place_t *place = Place_Of(thing);
        if (place != NULL) *place = (place_t){thing, thing->x, thing->y, thing->z};
    }
    if (heights_room < numsectors)
    {
        heights = realloc(heights, numsectors * sizeof(*heights));
        heights_room = numsectors;
    }
    for (int i = 0; i < numsectors; ++i)
        heights[i] = (heights_t){sectors[i].floorheight, sectors[i].ceilingheight};
    seen_viewz = player->viewz;
    seen_angle = player->mo->angle;
    for (int i = 0; i < NUMPSPRITES; ++i)
    {
        seen_gun[i][0] = player->psprites[i].sx;
        seen_gun[i][1] = player->psprites[i].sy;
    }
    seen_player = player->mo;
    seen_leveltime = leveltime;
}

static fixed_t Between(fixed_t from, fixed_t to, double part)
{
    if (abs(to - from) > FARTHEST_STEP) return to;
    return from + (fixed_t)((to - from) * part);
}

// Puts everything on its way for one picture. The engine's own state comes back in Put_Back.
static void Show_Between(double part)
{
    player_t *player = &players[consoleplayer];
    EACH_THING(thinker)
    {
        mobj_t *thing = (mobj_t *)thinker;
        place_t *place = Place_Of(thing);
        if (place == NULL || place->thing != thing) continue;
        place->now_x = thing->x;
        place->now_y = thing->y;
        place->now_z = thing->z;
        if (abs(thing->x - place->x) > FARTHEST_STEP || abs(thing->y - place->y) > FARTHEST_STEP) continue;
        thing->x = Between(place->x, thing->x, part);
        thing->y = Between(place->y, thing->y, part);
        thing->z = Between(place->z, thing->z, part);
    }
    for (int i = 0; i < numsectors; ++i)
    {
        heights[i].now_floor = sectors[i].floorheight;
        heights[i].now_ceiling = sectors[i].ceilingheight;
        sectors[i].floorheight = Between(heights[i].floor, sectors[i].floorheight, part);
        sectors[i].ceilingheight = Between(heights[i].ceiling, sectors[i].ceilingheight, part);
    }
    now_viewz = player->viewz;
    player->viewz = Between(seen_viewz, player->viewz, part);
    now_angle = player->mo->angle;
    angle_t before = seen_angle + turned_by_mouse;
    double waiting = Turns() ? steps_waiting * 8 * 65536 : 0;
    player->mo->angle = before + (int)((int)(now_angle - before) * part) - (angle_t)(int64_t)waiting;
    for (int i = 0; i < NUMPSPRITES; ++i)
    {
        pspdef_t *gun = &player->psprites[i];
        now_gun[i][0] = gun->sx;
        now_gun[i][1] = gun->sy;
        gun->sx = Between(seen_gun[i][0], gun->sx, part);
        gun->sy = Between(seen_gun[i][1], gun->sy, part);
    }
}

static void Put_Back(void)
{
    player_t *player = &players[consoleplayer];
    EACH_THING(thinker)
    {
        mobj_t *thing = (mobj_t *)thinker;
        place_t *place = Place_Of(thing);
        if (place == NULL || place->thing != thing) continue;
        thing->x = place->now_x;
        thing->y = place->now_y;
        thing->z = place->now_z;
    }
    for (int i = 0; i < numsectors; ++i)
    {
        sectors[i].floorheight = heights[i].now_floor;
        sectors[i].ceilingheight = heights[i].now_ceiling;
    }
    player->viewz = now_viewz;
    player->mo->angle = now_angle;
    for (int i = 0; i < NUMPSPRITES; ++i)
    {
        player->psprites[i].sx = now_gun[i][0];
        player->psprites[i].sy = now_gun[i][1];
    }
}

// Picture

void DG_Init(void) {}
void DG_SetWindowTitle(const char *title) {}

#define PAGE_WIDTH (DOOMGENERIC_RESX * VIEW_FINENESS)
#define PAGE_HEIGHT (DOOMGENERIC_RESY * VIEW_FINENESS)
#define BAR_TOP 168
// A colour of the Mate's face alone, which stands under BAR_TOP: above it the finer view shows through.
#define SEE_THROUGH 208

static byte ViewBuffer[PAGE_WIDTH * PAGE_HEIGHT];
byte *ViewBufferStart = ViewBuffer;

void View_Open(void) { memset(I_VideoBuffer, SEE_THROUGH, DOOMGENERIC_RESX * BAR_TOP); }

void View_Flatten(void)
{
    for (int i = 0; i < DOOMGENERIC_RESX * BAR_TOP; ++i)
        if (I_VideoBuffer[i] == SEE_THROUGH)
            I_VideoBuffer[i] = ViewBuffer[(i / DOOMGENERIC_RESX * PAGE_WIDTH + i % DOOMGENERIC_RESX) * VIEW_FINENESS];
}

void DG_DrawFrame(void)
{
    static uint32_t rgba[PAGE_WIDTH * PAGE_HEIGHT];
    uint32_t palette[256];
    for (int i = 0; i < 256; ++i)
        palette[i] = 0xff000000u | colors[i].b << 16 | colors[i].g << 8 | colors[i].r;
    for (int y = 0; y < PAGE_HEIGHT; ++y)
    {
        const byte *over = I_VideoBuffer + y / VIEW_FINENESS * DOOMGENERIC_RESX;
        const byte *view = ViewBuffer + y * PAGE_WIDTH;
        uint32_t *line = rgba + y * PAGE_WIDTH;
        for (int x = 0; x < PAGE_WIDTH; ++x)
        {
            byte color = over[x / VIEW_FINENESS];
            line[x] = palette[color == SEE_THROUGH && y < BAR_TOP * VIEW_FINENESS ? view[x] : color];
        }
    }
    page_picture(rgba, sizeof(rgba), now_ms);
}

// Sound effects

int use_libsamplerate = 0;
float libsamplerate_scale = 0.65f;

static boolean Sound_Init(boolean use_sfx_prefix) { return true; }
static void Sound_Shutdown(void) {}
static void Sound_Update(void) {}
static void Sound_Cache(sfxinfo_t *sounds, int num_sounds) {}

static int Sound_Lump(sfxinfo_t *sfx)
{
    char name[9];
    if (sfx->link != NULL) sfx = sfx->link;
    M_snprintf(name, sizeof(name), "ds%s", sfx->name);
    return W_CheckNumForName(name);
}

static int Sound_Start(sfxinfo_t *sfx, int channel, int volume, int separation)
{
    if (sfx->lumpnum < 0) return -1;
    int size = W_LumpLength(sfx->lumpnum);
    const byte *data = W_CacheLumpNum(sfx->lumpnum, PU_CACHE);
    // DMX: the format 3, the rate, the count, then samples with 16 bytes of padding at each end.
    if (size < 40 || data[0] != 3 || data[1] != 0) return -1;
    int count = data[4] | data[5] << 8 | data[6] << 16;
    if (count > size - 8) count = size - 8;
    if (count <= 32) return -1;
    page_sound(sfx->lumpnum, data + 24, count - 32, data[2] | data[3] << 8, channel, volume, separation);
    return channel;
}

static void Sound_Params(int channel, int volume, int separation)
{
    page_sound_params(channel, volume, separation);
}

static void Sound_Stop(int channel) { page_sound_stop(channel); }
static boolean Sound_Plays(int channel) { return page_sound_plays(channel); }

static snddevice_t sound_devices[] = {SNDDEVICE_SB};

sound_module_t DG_sound_module = {
    sound_devices, 1, Sound_Init, Sound_Shutdown, Sound_Lump, Sound_Update,
    Sound_Params, Sound_Start, Sound_Stop, Sound_Plays, Sound_Cache,
};

// Music: Chocolate Doom's OPL player writes through the callback it hooks here.

static int music_rate = 44100;
static music_callback_t music_callback;
static void *music_data;

int Mix_OpenAudio(int rate, Uint16 format, int channels, int slice)
{
    music_rate = rate;
    return 0;
}

int Mix_QuerySpec(int *rate, Uint16 *format, int *channels)
{
    *rate = music_rate;
    *format = AUDIO_S16SYS;
    *channels = 2;
    return 1;
}

void Mix_HookMusic(music_callback_t callback, void *data)
{
    music_callback = callback;
    music_data = data;
}

#define MUSIC_FRAMES 4096
static int16_t music_buffer[MUSIC_FRAMES * 2];

EMSCRIPTEN_KEEPALIVE int16_t *game_music(int frames)
{
    if (frames > MUSIC_FRAMES) frames = MUSIC_FRAMES;
    memset(music_buffer, 0, sizeof(music_buffer));
    if (music_callback != NULL) music_callback(music_data, (Uint8 *)music_buffer, frames * 4);
    return music_buffer;
}

void Platform_AdvanceMusic(void) { game_music(64); }

// The game

#define TIC_MS (1000.0 / TICRATE)

static double tic_ms;

void D_Display(void);
// The last stage of the end: 0 writes its text, 1 stands on its picture.
extern int finalestage;

extern boolean ai_mode;

EMSCRIPTEN_KEEPALIVE void game_start(int rate, int ai)
{
    static char *arguments[] = {
        "doom", "-iwad", "/freedoom1.wad", "-warp", "1", "1", "-skill", "3", "-nogui", NULL,
    };
    ai_mode = ai;
    snd_samplerate = rate;
    // Shift alone would change the letters typed, which the cheats read.
    key_speed = 0xf0;
    key_nextweapon = 0xf1;
    key_prevweapon = 0xf2;
    key_strafeleft = 'a';
    key_straferight = 'd';
    singletics = true;
    doomgeneric_Create(9, arguments);
    tic_ms = now_ms;
}

EMSCRIPTEN_KEEPALIVE uint32_t game_now(void) { return now_ms; }

EMSCRIPTEN_KEEPALIVE int game_in_level(void) { return gamestate == GS_LEVEL; }

EMSCRIPTEN_KEEPALIVE int game_over(void)
{
    if (gamestate == GS_FINALE) return finalestage == 1;
    return gamestate == GS_LEVEL && players[consoleplayer].playerstate == PST_DEAD;
}

EMSCRIPTEN_KEEPALIVE void game_again(void)
{
    if (gamestate == GS_FINALE) G_DeferedInitNew(gameskill, 1, 1);
    else players[consoleplayer].playerstate = PST_REBORN;
}

// The player's place, for the checks: x, y, where they look and what they have.
EMSCRIPTEN_KEEPALIVE double game_reads(int what)
{
    player_t *player = &players[consoleplayer];
    if (player->mo == NULL) return NAN;
    switch (what)
    {
        case 0: return player->mo->x / (double)FRACUNIT;
        case 1: return player->mo->y / (double)FRACUNIT;
        case 2: return player->mo->angle / 4294967296.0;
        case 3: return player->health;
        case 4: return player->ammo[am_clip];
        case 5: return gametic;
        case 6: return gamemap;
        default: return gamestate;
    }
}

// Runs the tics the clock has reached, then draws the moment between the last two.
EMSCRIPTEN_KEEPALIVE void game_frame(double ms)
{
    if (ms < now_ms) return;
    now_ms = (uint32_t)ms;
    if (ms - tic_ms > 4 * TIC_MS) tic_ms = ms - TIC_MS;
    while (ms - tic_ms >= TIC_MS)
    {
        tic_ms += TIC_MS;
        See_Level();
        Post_Keys();
        Post_Turn();
        TryRunTics();
    }
    if (gamestate == GS_LEVEL && players[consoleplayer].mo != NULL) S_UpdateSounds(players[consoleplayer].mo);

    boolean between = gamestate == GS_LEVEL && seen_leveltime >= 0
        && leveltime == seen_leveltime + 1 && players[consoleplayer].mo == seen_player;
    if (between) Show_Between((ms - tic_ms) / TIC_MS);
    D_Display();
    if (between) Put_Back();
    // A melt between two screens takes the engine's own time.
    if (now_ms > ms) tic_ms = now_ms;
}
