import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from "react";
import { SearchIcon, XIcon } from "lucide-react";
import { Link, useLocation, useNavigate } from "@tanstack/react-router";

import { Button } from "../ui/button";
import { Input } from "../ui/input";
import { Kbd } from "../ui/kbd";
import { List } from "../ui/list";
import { Page } from "../ui/page";
import { Row } from "../ui/row";
import { ScrollArea } from "../ui/scroll-area";
import { Text } from "../ui/text";
import {
  SidebarContent,
  SidebarFooter,
  SidebarGroup,
  SidebarMenu,
  SidebarMenuButton,
  SidebarMenuItem,
  useOptionalSidebar,
  SidebarInput,
} from "../ui/sidebar";
import { SidebarUtilityMenu } from "../sidebar/SidebarChrome";
import { AccountVoiceLine } from "../zerops/AccountVoiceLine";

import { cn } from "~/lib/utils";
import { useZeropsSessionOptional } from "~/zerops/sessionContext";
import { scrollToSettingsTarget } from "./settingsLayout";
import {
  settingsPageOffered,
  searchSettings,
  SETTINGS_NAV_GROUPS,
  SETTINGS_SECTION_LABELS,
  type SettingsPath,
  type SettingsSearchItem,
} from "./settingsSearch";
import { mayReadBilling } from "@t3tools/client-runtime/zerops/billingAccess";

import { SETTINGS_SECTION_ICONS } from "./settingsSectionIcons";
import { SectionHeader } from "~/components/ui/section";
import { SettingsFrame, SettingsSectionRow } from "./SettingsFrame";

function SettingsSectionIcon({ to }: { to: SettingsPath }) {
  const Icon = SETTINGS_SECTION_ICONS[to];
  return <Icon className="mt-0.5 size-3.5 shrink-0 text-sidebar-muted-foreground/60" />;
}

/** The nav's groups, each with the sections it shows: an empty group is not drawn. */
const shownNavGroups = (viewer: Parameters<typeof settingsPageOffered>[1]) =>
  SETTINGS_NAV_GROUPS.map((group) => ({
    label: group.label,
    sections: group.sections.filter((to) => settingsPageOffered(to, viewer)),
  })).filter((group) => group.sections.length > 0);

function SettingsNavigation({
  pathname,
  inSidebar = false,
}: {
  readonly pathname: string;
  readonly inSidebar?: boolean;
}) {
  const navigate = useNavigate();
  const organization = useZeropsSessionOptional()?.activeOrganization ?? null;
  const withOrganization = organization !== null;
  const administers = mayReadBilling(organization?.roleCode);
  const navGroups = shownNavGroups({ withOrganization, administers });
  const currentHash = useLocation({ select: (location) => location.hash });
  const { open, setOpen } = useOptionalSidebar() ?? {};
  const searchInputRef = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  const [activeResultIndex, setActiveResultIndex] = useState(0);
  const results = useMemo(
    () =>
      searchSettings(query).filter(({ to }) =>
        settingsPageOffered(to, { withOrganization, administers }),
      ),
    [query, withOrganization, administers],
  );
  const activeResult = results[activeResultIndex];
  const isSearching = query.trim().length > 0;
  const hasResults = results.length > 0;

  useEffect(() => {
    const result = results[activeResultIndex];
    if (!result) return;
    document
      .getElementById(`settings-search-result-${result.id}`)
      ?.scrollIntoView({ block: "nearest" });
  }, [activeResultIndex, results]);

  useEffect(() => {
    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key !== "/" || event.metaKey || event.ctrlKey || event.altKey) return;

      const target = event.target;
      if (
        target instanceof HTMLElement &&
        (target.tagName === "INPUT" ||
          target.tagName === "TEXTAREA" ||
          target.isContentEditable ||
          // Keep focus inside open dialogs and popups instead of escaping
          // their focus trap into the sidebar search.
          target.closest('[role="dialog"], [aria-modal="true"], [data-slot$="popup"]') !== null)
      ) {
        return;
      }

      event.preventDefault();
      if (inSidebar && open === false) setOpen?.(true);
      requestAnimationFrame(() => {
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
      });
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [inSidebar, open, setOpen]);
  const clearSearch = useCallback(() => {
    setQuery("");
    setActiveResultIndex(0);
  }, []);
  const handleSearchResultClick = useCallback(
    (item: SettingsSearchItem) => {
      clearSearch();
      const targetId = item.targetId ?? item.id;
      if (pathname === item.to && currentHash.replace(/^#/, "") === targetId) {
        scrollToSettingsTarget(targetId);
        return;
      }
      void navigate({
        to: item.to,
        hash: targetId,
        replace: inSidebar,
        hashScrollIntoView: false,
      });
    },
    [clearSearch, currentHash, inSidebar, navigate, pathname],
  );
  const handleSearchKeyDown = useCallback(
    (event: KeyboardEvent<HTMLInputElement>) => {
      if (event.key === "Escape" && isSearching) {
        event.preventDefault();
        event.stopPropagation();
        clearSearch();
        return;
      }
      if (results.length === 0) return;
      if (event.key === "ArrowDown") {
        event.preventDefault();
        setActiveResultIndex((index) => (index + 1) % results.length);
        return;
      }
      if (event.key === "ArrowUp") {
        event.preventDefault();
        setActiveResultIndex((index) => (index - 1 + results.length) % results.length);
        return;
      }
      if (event.key === "Enter") {
        event.preventDefault();
        const result = results[activeResultIndex];
        if (result) handleSearchResultClick(result);
      }
    },
    [activeResultIndex, clearSearch, handleSearchResultClick, isSearching, results],
  );
  const SearchInput = inSidebar ? SidebarInput : Input;
  const resultsProps = {
    id: "settings-search-results",
    role: "listbox",
    "aria-label": "Settings search results",
  };
  const resultsRows = results.map((item, index) => {
    const active = index === activeResultIndex;
    const action = {
      id: `settings-search-result-${item.id}`,
      role: "option",
      "aria-selected": active,
      tabIndex: -1,
      onMouseMove: () => setActiveResultIndex(index),
      onClick: () => handleSearchResultClick(item),
    };

    return inSidebar ? (
      <SidebarMenuItem key={item.id} role="presentation">
        <SidebarMenuButton
          {...action}
          className="h-auto min-h-10 items-start"
          isActive={active}
          size="sm"
        >
          <SettingsSectionIcon to={item.to} />
          <span className="min-w-0 flex-1">
            <span className="block truncate text-body font-medium text-sidebar-foreground">
              {item.title}
            </span>
            <span className="block truncate text-2xs text-sidebar-muted-foreground/75">
              {SETTINGS_SECTION_LABELS[item.to]}
            </span>
          </span>
        </SidebarMenuButton>
      </SidebarMenuItem>
    ) : (
      <li key={item.id} role="presentation">
        <Row
          {...action}
          data-highlighted={active ? "" : undefined}
          line={SETTINGS_SECTION_LABELS[item.to]}
          pressable
          render={<button type="button" />}
          size="sm"
          title={item.title}
        />
      </li>
    );
  });

  return (
    <div className="flex flex-col gap-2">
      <div
        className={cn(
          "flex items-center gap-2",
          inSidebar &&
            "h-8 rounded-control px-2 py-1.5 text-body font-medium text-sidebar-muted-foreground hover:bg-sidebar-row-hover hover:text-sidebar-foreground pointer-coarse:h-10",
        )}
      >
        {inSidebar ? (
          <SearchIcon className="size-4 shrink-0 text-sidebar-muted-foreground/80" />
        ) : null}
        <SearchInput
          ref={searchInputRef}
          nativeInput
          type="search"
          value={query}
          onChange={(event) => {
            setQuery(event.currentTarget.value);
            setActiveResultIndex(0);
          }}
          onKeyDown={handleSearchKeyDown}
          placeholder={inSidebar ? "Search" : "Search settings"}
          aria-label="Search settings"
          role="combobox"
          aria-autocomplete="list"
          aria-expanded={hasResults}
          aria-controls={hasResults ? "settings-search-results" : undefined}
          aria-activedescendant={
            activeResult ? `settings-search-result-${activeResult.id}` : undefined
          }
          className="min-w-0 flex-1"
        />
        {isSearching ? (
          <Button
            type="button"
            size="icon-sm"
            variant="ghost"
            className="shrink-0"
            aria-label="Clear settings search"
            onClick={() => {
              clearSearch();
              searchInputRef.current?.focus();
            }}
          >
            <XIcon />
          </Button>
        ) : inSidebar ? (
          <span className="flex pointer-coarse:hidden">
            <Kbd>/</Kbd>
          </span>
        ) : null}
      </div>
      {isSearching ? (
        !hasResults ? (
          <Text className="px-2 py-6 text-center" render={<p />} role="status" variant="note">
            No settings found
          </Text>
        ) : inSidebar ? (
          <SidebarMenu {...resultsProps}>{resultsRows}</SidebarMenu>
        ) : (
          <List edges render={<ul />} {...resultsProps}>
            {resultsRows}
          </List>
        )
      ) : (
        <div className={cn("flex flex-col", inSidebar ? "gap-4 pt-1" : "gap-6 pt-3")}>
          {navGroups.map((group, index) => {
            const headingId = `settings-nav-group-${String(index)}`;
            return (
              <div aria-labelledby={headingId} key={group.label} role="group">
                <div className={inSidebar ? "px-2.5" : "pb-2"}>
                  <SectionHeader
                    id={headingId}
                    size={inSidebar ? "panel" : "page"}
                    title={group.label}
                  />
                </div>
                {inSidebar ? (
                  <SidebarMenu>
                    {group.sections.map((to) => {
                      const Icon = SETTINGS_SECTION_ICONS[to];
                      return (
                        <SidebarMenuItem key={to}>
                          <SidebarMenuButton
                            className="pointer-coarse:h-10"
                            isActive={pathname === to || pathname.startsWith(`${to}/`)}
                            onClick={() => {
                              void navigate({
                                to,
                                hash: "",
                                replace: true,
                                hashScrollIntoView: false,
                              });
                            }}
                          >
                            <Icon />
                            <span className="truncate">{SETTINGS_SECTION_LABELS[to]}</span>
                          </SidebarMenuButton>
                        </SidebarMenuItem>
                      );
                    })}
                  </SidebarMenu>
                ) : (
                  <List edges render={<ul />}>
                    {group.sections.map((to) => {
                      const Icon = SETTINGS_SECTION_ICONS[to];
                      return (
                        <SettingsSectionRow
                          key={to}
                          lead={<Icon aria-hidden="true" />}
                          render={<Link to={to} />}
                          title={SETTINGS_SECTION_LABELS[to]}
                        />
                      );
                    })}
                  </List>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}

export function SettingsSidebarNav({ pathname }: { readonly pathname: string }) {
  return (
    <>
      <SidebarContent className="overflow-x-hidden">
        <SidebarGroup>
          <SettingsNavigation inSidebar pathname={pathname} />
        </SidebarGroup>
      </SidebarContent>
      {/* The account's one line, as at the menu's foot: settings replace the menu, not the lapse. */}
      <AccountVoiceLine />
      <SidebarFooter>
        <SidebarUtilityMenu />
      </SidebarFooter>
    </>
  );
}

export function SettingsSectionListPage({ pathname }: { readonly pathname: string }) {
  return (
    <ScrollArea className="min-h-0 flex-1">
      <Page belowBar>
        <SettingsFrame title="Settings">
          <nav aria-label="Settings sections">
            <SettingsNavigation pathname={pathname} />
          </nav>
        </SettingsFrame>
      </Page>
    </ScrollArea>
  );
}
