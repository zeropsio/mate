import type {
  ThreadHeaderControls as IosThreadHeaderControls,
  useThreadGitRightHeaderItems as useIosThreadGitRightHeaderItems,
} from "./ThreadHeaderControls";

type ThreadHeaderControlsProps = Parameters<typeof IosThreadHeaderControls>[0];
const EMPTY_HEADER_ITEMS: ReturnType<typeof useIosThreadGitRightHeaderItems> = [];

export function useThreadGitRightHeaderItems(_props: ThreadHeaderControlsProps) {
  return EMPTY_HEADER_ITEMS;
}

export function useThreadGitCenterHeaderItems(_props: ThreadHeaderControlsProps) {
  return EMPTY_HEADER_ITEMS;
}

export function ThreadHeaderControls(_props: ThreadHeaderControlsProps) {
  return null;
}
