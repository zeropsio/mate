/** Voice's two pages, one name in both rooms, and the links that lead to them. */
import { Link } from "@tanstack/react-router";

export const ORGANIZATION_VOICE = "/settings/voice";
export const YOUR_VOICE = "/settings/your-voice";

export const organizationVoiceLink = <Link to={ORGANIZATION_VOICE} />;
export const yourVoiceLink = <Link to={YOUR_VOICE} />;
export const voiceUsagePage = <Link search={{ view: "voice" }} to="/usage" />;
