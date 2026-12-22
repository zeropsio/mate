/** A Mac with a mouse: an iPad names itself a Mac too, and the Mac app is not for it. */
export const onMac = () => /^mac/iu.test(navigator.platform) && navigator.maxTouchPoints === 0;
