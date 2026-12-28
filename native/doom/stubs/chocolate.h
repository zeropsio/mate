// SPDX-License-Identifier: GPL-2.0-or-later
// What Chocolate Doom's music files read from its own headers and doomgeneric's do not have.
#ifndef STUB_CHOCOLATE_H
#define STUB_CHOCOLATE_H

#define I_Realloc realloc
#define PACKED_STRUCT(...) struct __VA_ARGS__ __attribute__((packed))
#define SDL_SwapBE16(value) __builtin_bswap16(value)
#define SDL_SwapBE32(value) __builtin_bswap32(value)

typedef enum { opl_doom1_1_666, opl_doom2_1_666, opl_doom_1_9 } opl_driver_ver_t;

#endif
