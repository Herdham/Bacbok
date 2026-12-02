import { Routes, Route, Navigate } from "react-router-dom";
import Splash from "./pages/Splash.jsx";
import Welcome from "./pages/Welcome.jsx";
import ChooseMethod from "./pages/ChooseMethod.jsx";
import Entry from "./pages/Entry.jsx";
import Verify from "./pages/Verify.jsx";
import ProfileSetup from "./pages/ProfileSetup.jsx";
import Chats from "./pages/Chats.jsx";
import Conversation from "./pages/Conversation.jsx";
import NewGroup from "./pages/NewGroup.jsx";
import GroupInfo from "./pages/GroupInfo.jsx";
import AddMembers from "./pages/AddMembers.jsx";
import Settings from "./pages/Settings.jsx";
import PrivacySettings from "./pages/PrivacySettings.jsx";
import Devices from "./pages/Devices.jsx";
import Appearance from "./pages/Appearance.jsx";
import BlockedContacts from "./pages/BlockedContacts.jsx";
import Profile from "./pages/Profile.jsx";
import EditProfile from "./pages/EditProfile.jsx";
import FollowList from "./pages/FollowList.jsx";
import Explore from "./pages/Explore.jsx";
import People from "./pages/People.jsx";
import Contacts from "./pages/Contacts.jsx";
import Requests from "./pages/Requests.jsx";
import ComingSoon from "./pages/ComingSoon.jsx";
import TabsLayout from "./components/TabsLayout.jsx";
import Calls from "./pages/Calls.jsx";
import CallScreen from "./components/CallScreen.jsx";
import { CallProvider } from "./lib/call.jsx";
import { ChatProvider } from "./lib/chat.jsx";
import { getToken } from "./lib/session.js";

// Wrap a page in <Protected> and it is only reachable when logged in.
function Protected({ children }) {
  return getToken() ? children : <Navigate to="/welcome" replace />;
}

// ChatProvider wraps EVERYTHING so the live connection survives moving between screens.
export default function App() {
  return (
    <ChatProvider>
      <CallProvider>
      <Routes>
        <Route path="/" element={<Splash />} />
        <Route path="/welcome" element={<Welcome />} />

        {/* Signup and login share the same screens; "mode" only changes wording. */}
        <Route path="/signup" element={<ChooseMethod mode="signup" />} />
        <Route path="/login" element={<ChooseMethod mode="login" />} />
        <Route path="/signup/phone" element={<Entry channel="phone" mode="signup" />} />
        <Route path="/signup/email" element={<Entry channel="email" mode="signup" />} />
        <Route path="/login/phone" element={<Entry channel="phone" mode="login" />} />
        <Route path="/login/email" element={<Entry channel="email" mode="login" />} />
        <Route path="/verify" element={<Verify />} />

        <Route path="/profile-setup" element={<Protected><ProfileSetup /></Protected>} />

        {/* Pages that show the bottom tab bar (Chats, Calls, Posts, Explore, Settings). */}
        <Route element={<Protected><TabsLayout /></Protected>}>
          <Route path="/chats" element={<Chats />} />
          <Route path="/calls" element={<Calls />} />
          <Route path="/posts" element={<ComingSoon title="Posts" />} />
          <Route path="/explore" element={<Explore />} />
          <Route path="/settings" element={<Settings />} />
        </Route>

        {/* A conversation uses the whole screen (no tab bar). */}
        <Route path="/chat/:id" element={<Protected><Conversation /></Protected>} />
        <Route path="/chat/:id/info" element={<Protected><GroupInfo /></Protected>} />
        <Route path="/chat/:id/add" element={<Protected><AddMembers /></Protected>} />
        <Route path="/groups/new" element={<Protected><NewGroup /></Protected>} />

        {/* Settings sub-pages. */}
        <Route path="/settings/privacy" element={<Protected><PrivacySettings /></Protected>} />
        <Route path="/settings/devices" element={<Protected><Devices /></Protected>} />
        <Route path="/settings/appearance" element={<Protected><Appearance /></Protected>} />
        <Route path="/settings/blocked" element={<Protected><BlockedContacts /></Protected>} />

        {/* Profiles: your own (/profile) and other people (/u/:id). */}
        <Route path="/profile" element={<Protected><Profile /></Protected>} />
        <Route path="/profile/edit" element={<Protected><EditProfile /></Protected>} />
        <Route path="/u/:id" element={<Protected><Profile /></Protected>} />
        <Route path="/u/:id/followers" element={<Protected><FollowList kind="followers" /></Protected>} />
        <Route path="/u/:id/following" element={<Protected><FollowList kind="following" /></Protected>} />

        {/* Discovery. */}
        <Route path="/people" element={<Protected><People /></Protected>} />
        <Route path="/people/contacts" element={<Protected><Contacts /></Protected>} />
        <Route path="/people/requests" element={<Protected><Requests /></Protected>} />

        <Route path="*" element={<Navigate to="/" replace />} />
      </Routes>
      <CallScreen />
      </CallProvider>
    </ChatProvider>
  );
}
