// SPDX-License-Identifier: GPL-2.0-or-later
#ifndef STUB_SDL_MIXER_H
#define STUB_SDL_MIXER_H

#include "SDL.h"

typedef void (*music_callback_t)(void *data, Uint8 *buffer, int bytes);

int Mix_OpenAudio(int rate, Uint16 format, int channels, int slice);
int Mix_QuerySpec(int *rate, Uint16 *format, int *channels);
void Mix_HookMusic(music_callback_t callback, void *data);
#define Mix_CloseAudio() ((void)0)
#define Mix_GetError() ""

#endif
