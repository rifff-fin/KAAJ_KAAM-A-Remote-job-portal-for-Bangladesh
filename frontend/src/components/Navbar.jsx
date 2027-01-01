import React, { useState, useEffect, useRef } from "react";
import { Link, NavLink, useNavigate } from "react-router-dom";
import {
  Bell,
  User,
  LogOut,
  Briefcase,
  Menu,
  X,
  MessageSquare,
  Phone,
  PhoneOff,
  Video,
  CalendarDays,
  Settings,
  Shield,
  ShieldCheck,
  LayoutDashboard,
  ChevronDown,
  CheckCheck,
  Home,
  Layers,
  Rss,
  Package,
  PlusCircle,
} from "lucide-react";
import { socket } from "../socket";
import API from "../api";
import { AUTH_CHANGE_EVENT, getUser } from "../utils/auth";
import { logout as endSession } from "../utils/session";
import UpcomingMeetingsPanel from "./UpcomingMeetingsPanel";
import Toast from "./Toast";
import SearchBar from "./SearchBar";
import logo from "../assets/kajkamlogo.jpg";
import { Avatar, Badge, Button, EmptyState, IconButton, cn } from "./ui";

export default function Navbar() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [time, setTime] = useState("");
  const [mobileOpen, setMobileOpen] = useState(false);
  const [userMenuOpen, setUserMenuOpen] = useState(false);
  const [notificationsOpen, setNotificationsOpen] = useState(false);
  const [messagesOpen, setMessagesOpen] = useState(false);
  const [unreadCount, setUnreadCount] = useState(0);
  const [recentConversations, setRecentConversations] = useState([]);
  const [incomingCall, setIncomingCall] = useState(null);
  const [notifications, setNotifications] = useState([]);
  const [notificationCount, setNotificationCount] = useState(0);
  const [meetingsOpen, setMeetingsOpen] = useState(false);
  const [upcomingMeetingsCount, setUpcomingMeetingsCount] = useState(0);
  const [toast, setToast] = useState(null);
  const userMenuRef = useRef(null);
  const notifRef = useRef(null);
  const messagesRef = useRef(null);

  // Load user and listen for auth changes
  useEffect(() => {
    const loadUser = () => {
      const stored = getUser();
      setUser(stored);
    };

    loadUser();
    window.addEventListener(AUTH_CHANGE_EVENT, loadUser);
    return () => window.removeEventListener(AUTH_CHANGE_EVENT, loadUser);
  }, []);

  // Live BD Time
  useEffect(() => {
    const update = () => {
      const bd = new Date().toLocaleString("en-US", {
        timeZone: "Asia/Dhaka",
        hour: "2-digit",
        minute: "2-digit",
        hour12: false,
      });
      setTime(bd);
    };
    update();
    const id = setInterval(update, 1000);
    return () => clearInterval(id);
  }, []);

  // Fetch unread messages count and notifications
  useEffect(() => {
    if (!user) return;

    const fetchUnreadCount = async () => {
      try {
        const response = await API.get("/chat/unread-count");
        setUnreadCount(response.data.unreadCount || 0);
      } catch (err) {
        console.error("Error fetching unread count:", err);
      }
    };

    const fetchRecentConversations = async () => {
      try {
        const response = await API.get("/chat/conversations?limit=5");
        setRecentConversations(response.data.conversations || []);
      } catch (err) {
        console.error("Error fetching conversations:", err);
      }
    };

    const fetchNotifications = async () => {
      try {
        const response = await API.get("/notifications?limit=10");
        setNotifications(response.data.notifications || []);
        setNotificationCount(response.data.unreadCount || 0);
      } catch (err) {
        console.error("Error fetching notifications:", err);
      }
    };

    const fetchUpcomingMeetingsCount = async () => {
      try {
        const response = await API.get("/meetings/upcoming");
        const meetings = response.data.meetings || response.data || [];
        setUpcomingMeetingsCount(meetings.length);
      } catch (err) {
        console.error("Error fetching upcoming meetings:", err);
      }
    };

    fetchUnreadCount();
    fetchRecentConversations();
    fetchNotifications();
    fetchUpcomingMeetingsCount();

    // Listen for new messages and calls
    socket.connect();
    socket.on("receive_message", () => {
      fetchUnreadCount();
      fetchRecentConversations();
    });

    socket.on("new_notification", (data) => {
      fetchNotifications();
      // Refresh meetings count if it's a meeting notification
      if (data.type?.includes("meeting")) {
        fetchUpcomingMeetingsCount();
      }
    });

    socket.on("meeting:invite", () => {
      fetchUpcomingMeetingsCount();
    });

    socket.on("call:incoming", (data) => {
      // Only set incoming call if no call is currently displayed
      setIncomingCall((prevCall) => {
        if (prevCall) {
          return prevCall;
        }
        return data;
      });
    });

    socket.on("new_notification", () => {
      fetchNotifications();
    });

    const interval = setInterval(() => {
      fetchUnreadCount();
      fetchNotifications();
    }, 30000); // Refresh every 30s

    return () => {
      socket.off("receive_message");
      socket.off("call:incoming");
      socket.off("new_notification");
      clearInterval(interval);
    };
  }, [user]);

  // Close dropdowns on outside click
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (userMenuRef.current && !userMenuRef.current.contains(event.target)) {
        setUserMenuOpen(false);
      }
      if (notifRef.current && !notifRef.current.contains(event.target)) {
        setNotificationsOpen(false);
      }
      if (messagesRef.current && !messagesRef.current.contains(event.target)) {
        setMessagesOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);
    return () => document.removeEventListener("mousedown", handleClickOutside);
  }, []);

  const logout = async () => {
    await endSession();
    setUser(null);
    navigate("/login");
  };

  // Helper to get avatar URL. With no uploaded avatar it returns null and the
  // <Avatar> component draws initials locally (names never go to a third party).
  const getAvatarUrl = (avatar) => {
    if (avatar) {
      if (avatar.startsWith("http")) return avatar;
      return `${API.defaults.baseURL}${avatar}`;
    }
    return null;
  };

  const handleAcceptCall = async (call) => {
    setIncomingCall(null);

    try {
      // Fetch conversation details to get other user info
      const response = await API.get(
        `/chat/conversations/${call.conversationId}`
      );
      const otherUser = response.data.participants.find(
        (p) => p._id !== user?.id
      );

      // Open chat window with call acceptance
      if (window.openMessagePopup) {
        window.openMessagePopup(call.conversationId, otherUser, call);
      } else {
        // Navigate to chat with call data in state
        navigate(`/chat/${call.conversationId}`, {
          state: { incomingCall: call },
        });
      }
    } catch (err) {
      console.error("Error accepting call:", err);
      setToast({ message: "Failed to accept call. Please try again.", type: 'error' });
    }
  };

  const handleRejectCall = () => {
    if (incomingCall) {
      socket.emit("call:reject", {
        conversationId: incomingCall.conversationId,
        to: incomingCall.from,
      });
      setIncomingCall(null);
    }
  };

  // Clear incoming call after 30 seconds if not answered
  useEffect(() => {
    if (incomingCall) {
      const timeout = setTimeout(() => {
        handleRejectCall();
      }, 30000);

      return () => clearTimeout(timeout);
    }
  }, [incomingCall]);

  const navLinkClass = ({ isActive }) =>
    cn(
      "relative inline-flex h-16 items-center px-1 text-sm font-medium transition-colors",
      "after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 after:rounded-full after:transition-colors",
      isActive
        ? "text-brand-700 after:bg-brand-600"
        : "text-ink-muted hover:text-ink after:bg-transparent"
    );

  const mobileLinkClass = ({ isActive }) =>
    cn(
      "flex items-center gap-3 rounded-lg px-3 py-2.5 text-sm font-medium transition-colors",
      isActive ? "bg-brand-50 text-brand-700" : "text-ink hover:bg-surface-sunken"
    );

  const menuItemClass =
    "flex w-full items-center gap-3 rounded-lg px-3 py-2 text-sm text-ink transition-colors hover:bg-surface-sunken focus:outline-none focus-visible:bg-surface-sunken";

  // Dropdown panels: full-width sheet under the bar on phones, anchored popover from sm up.
  const panelClass =
    "fixed inset-x-3 top-[4.25rem] z-[60] overflow-hidden rounded-xl border border-line bg-white shadow-overlay motion-safe:animate-scale-in sm:absolute sm:inset-x-auto sm:right-0 sm:top-full sm:mt-2";

  const roleLabel =
    user?.role === "seller" ? "Freelancer" : user?.role === "admin" ? "Admin" : "Client";

  return (
    <>
      {/* Toast Notification */}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}

      <nav
        className="sticky top-0 z-50 border-b border-line bg-white/95 backdrop-blur supports-[backdrop-filter]:bg-white/85"
        aria-label="Main"
      >
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <div className="flex h-16 items-center gap-3 lg:gap-6">
            {/* Brand */}
            <Link
              to="/"
              className="group flex shrink-0 items-center gap-2.5 rounded-lg focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
            >
              <img
                src={logo}
                alt="KAAJ KAAM logo"
                className="h-9 w-9 shrink-0 rounded-lg object-contain ring-1 ring-line"
              />
              <span className="hidden font-display text-lg font-extrabold tracking-tight text-ink sm:inline">
                KAAJ<span className="text-brand-600"> KAAM</span>
              </span>
            </Link>

            {/* Desktop Navigation */}
            <div className="hidden items-center gap-5 lg:flex">
              <NavLink to="/feed" className={navLinkClass}>
                Feed
              </NavLink>
              <NavLink to="/gigs" className={navLinkClass}>
                Gigs
              </NavLink>

              {user?.role === "seller" && (
                <>
                  <NavLink to="/jobs" className={navLinkClass}>
                    Find Work
                  </NavLink>
                  <NavLink to="/seller-dashboard" className={navLinkClass}>
                    My Dashboard
                  </NavLink>
                </>
              )}

              {user?.role === "buyer" && (
                <>
                  <NavLink to="/post-job" className={navLinkClass}>
                    Post Job
                  </NavLink>
                  <NavLink to="/client-dashboard" className={navLinkClass}>
                    My Dashboard
                  </NavLink>
                </>
              )}

              {user && (
                <NavLink to="/orders" className={navLinkClass}>
                  Orders
                </NavLink>
              )}

              {!user && (
                <NavLink to="/security" className={navLinkClass}>
                  How we protect you
                </NavLink>
              )}
            </div>

            {/* Search Bar - Desktop */}
            <div className="hidden min-w-0 flex-1 md:block lg:max-w-md">
              <SearchBar placeholder="Search people, gigs, jobs…" compact />
            </div>

            <div className="flex-1 md:hidden" />

            {/* Right Side */}
            <div className="flex shrink-0 items-center gap-1 sm:gap-1.5">
              {/* BD Time */}
              {user && (
                <div
                  className="mr-1 hidden items-center gap-2 rounded-full border border-line bg-surface-muted px-3 py-1 2xl:flex"
                  title="Bangladesh time (Asia/Dhaka)"
                >
                  <span className="relative flex h-2 w-2">
                    <span className="absolute inline-flex h-full w-full rounded-full bg-brand-400 opacity-60 motion-safe:animate-ping" />
                    <span className="relative inline-flex h-2 w-2 rounded-full bg-brand-500" />
                  </span>
                  <span className="font-mono text-xs font-medium text-ink-muted tabular-nums">
                    {time} BD
                  </span>
                </div>
              )}

              {user ? (
                <>
                  {/* Messages */}
                  <div className="relative" ref={messagesRef}>
                    <IconButton
                      label="Messages"
                      badge={unreadCount}
                      active={messagesOpen}
                      aria-expanded={messagesOpen}
                      onClick={() => setMessagesOpen(!messagesOpen)}
                    >
                      <MessageSquare size={20} />
                    </IconButton>

                    {messagesOpen && (
                      <div className={cn(panelClass, "sm:w-96")}>
                        <div className="flex items-center justify-between border-b border-line px-4 py-3">
                          <h3 className="font-display text-sm font-semibold text-ink">
                            Messages
                          </h3>
                          <Link
                            to="/messages"
                            onClick={() => setMessagesOpen(false)}
                            className="text-xs font-semibold text-brand-700 hover:text-brand-800"
                          >
                            View all
                          </Link>
                        </div>
                        <div className="max-h-96 overflow-y-auto scrollbar-thin">
                          {recentConversations.length === 0 ? (
                            <EmptyState
                              className="py-10"
                              icon={<MessageSquare size={24} />}
                              title="No conversations yet"
                              description="When you message a client or freelancer it will show up here."
                            />
                          ) : (
                            recentConversations.map((conv) => {
                              const otherUser = conv.participants.find(
                                (p) => p._id !== user.id
                              );
                              if (!otherUser) return null;
                              const hasUnread =
                                (conv.unreadCount && conv.unreadCount[user.id]) > 0;
                              return (
                                <div
                                  key={conv._id}
                                  onClick={() => {
                                    if (window.openMessagePopup)
                                      window.openMessagePopup(conv._id, otherUser);
                                    setMessagesOpen(false);
                                  }}
                                  className={cn(
                                    "flex cursor-pointer items-center gap-3 border-b border-line/70 px-4 py-3 transition-colors last:border-0 hover:bg-surface-muted",
                                    hasUnread && "bg-brand-50/60"
                                  )}
                                >
                                  <Link
                                    to={`/profile/${otherUser?._id}`}
                                    className="relative shrink-0"
                                  >
                                    <Avatar
                                      src={getAvatarUrl(
                                        otherUser?.profile?.avatar,
                                        otherUser?.name
                                      )}
                                      name={otherUser?.name}
                                      size="md"
                                    />
                                    {hasUnread && (
                                      <span className="absolute -right-0.5 -top-0.5 h-3 w-3 rounded-full bg-brand-600 ring-2 ring-white" />
                                    )}
                                  </Link>
                                  <div className="min-w-0 flex-1">
                                    <Link
                                      to={`/profile/${otherUser?._id}`}
                                      className={cn(
                                        "block truncate text-sm text-ink transition-colors hover:text-brand-700",
                                        hasUnread ? "font-semibold" : "font-medium"
                                      )}
                                    >
                                      {otherUser?.name}
                                    </Link>
                                    <p
                                      className={cn(
                                        "truncate text-xs",
                                        hasUnread ? "text-ink" : "text-ink-subtle"
                                      )}
                                    >
                                      {conv.lastMessage?.text || "No messages yet"}
                                    </p>
                                  </div>
                                </div>
                              );
                            })
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* Meetings */}
                  <IconButton
                    label="Upcoming meetings"
                    badge={upcomingMeetingsCount}
                    badgeTone="brand"
                    active={meetingsOpen}
                    onClick={() => setMeetingsOpen(true)}
                  >
                    <CalendarDays size={20} />
                  </IconButton>

                  {/* Notifications */}
                  <div className="relative" ref={notifRef}>
                    <IconButton
                      label="Notifications"
                      badge={notificationCount}
                      active={notificationsOpen}
                      aria-expanded={notificationsOpen}
                      onClick={() => setNotificationsOpen(!notificationsOpen)}
                    >
                      <Bell size={20} />
                    </IconButton>

                    {notificationsOpen && (
                      <div className={cn(panelClass, "sm:w-96")}>
                        <div className="flex items-center justify-between border-b border-line px-4 py-3">
                          <h3 className="font-display text-sm font-semibold text-ink">
                            Notifications
                          </h3>
                          {notificationCount > 0 && (
                            <button
                              onClick={async () => {
                                try {
                                  await API.put("/notifications/read/all");
                                  setNotificationCount(0);
                                  setNotifications((prev) =>
                                    prev.map((n) => ({ ...n, isRead: true }))
                                  );
                                } catch (err) {
                                  console.error(
                                    "Error marking all as read:",
                                    err
                                  );
                                }
                              }}
                              className="inline-flex items-center gap-1 text-xs font-semibold text-brand-700 hover:text-brand-800"
                            >
                              <CheckCheck size={14} />
                              Mark all read
                            </button>
                          )}
                        </div>
                        <div className="max-h-96 overflow-y-auto scrollbar-thin">
                          {notifications.length === 0 ? (
                            <EmptyState
                              className="py-10"
                              icon={<Bell size={24} />}
                              title="You're all caught up"
                              description="Order updates, proposals and meeting invites will appear here."
                            />
                          ) : (
                            notifications.map((notif) => (
                              <button
                                type="button"
                                key={notif._id}
                                onClick={async () => {
                                  if (!notif.isRead) {
                                    try {
                                      await API.put(
                                        `/notifications/${notif._id}/read`
                                      );
                                      setNotifications((prev) =>
                                        prev.map((n) =>
                                          n._id === notif._id
                                            ? { ...n, isRead: true }
                                            : n
                                        )
                                      );
                                      setNotificationCount((prev) =>
                                        Math.max(0, prev - 1)
                                      );
                                    } catch (err) {
                                      console.error("Error marking as read:", err);
                                    }
                                  }
                                  setNotificationsOpen(false);
                                  // Navigate based on notification type
                                  if (notif.relatedModel === "Order") {
                                    navigate("/orders");
                                  } else if (
                                    notif.relatedModel === "Conversation"
                                  ) {
                                    navigate("/messages");
                                  } else if (notif.relatedModel === "Job") {
                                    navigate("/jobs");
                                  } else if (notif.relatedModel === "Meeting") {
                                    // Open meetings panel
                                    setMeetingsOpen(true);
                                  }
                                }}
                                className={cn(
                                  "flex w-full items-start gap-3 border-b border-line/70 px-4 py-3 text-left transition-colors last:border-0 hover:bg-surface-muted focus:outline-none focus-visible:bg-surface-muted",
                                  !notif.isRead && "bg-brand-50/60"
                                )}
                              >
                                <span
                                  className={cn(
                                    "mt-1.5 h-2 w-2 shrink-0 rounded-full",
                                    !notif.isRead ? "bg-brand-600" : "bg-transparent"
                                  )}
                                  aria-hidden="true"
                                />
                                <span className="min-w-0 flex-1">
                                  <span className="block text-sm font-semibold text-ink">
                                    {notif.title}
                                  </span>
                                  <span className="mt-0.5 block text-xs leading-relaxed text-ink-muted">
                                    {notif.message}
                                  </span>
                                  <span className="mt-1 block text-[11px] text-ink-subtle">
                                    {new Date(notif.createdAt).toLocaleDateString(
                                      "en-US",
                                      {
                                        month: "short",
                                        day: "numeric",
                                        hour: "2-digit",
                                        minute: "2-digit",
                                      }
                                    )}
                                  </span>
                                </span>
                              </button>
                            ))
                          )}
                        </div>
                      </div>
                    )}
                  </div>

                  {/* User Menu */}
                  <div className="relative ml-1" ref={userMenuRef}>
                    <button
                      type="button"
                      onClick={() => setUserMenuOpen(!userMenuOpen)}
                      aria-expanded={userMenuOpen}
                      aria-haspopup="menu"
                      className={cn(
                        "flex items-center gap-2 rounded-full p-0.5 transition-colors hover:bg-surface-sunken focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2 md:rounded-lg md:py-1 md:pl-1 md:pr-2",
                        userMenuOpen && "bg-surface-sunken"
                      )}
                    >
                      <Avatar
                        src={getAvatarUrl(user?.profile?.avatar)}
                        name={user?.name}
                        size="sm"
                      />
                      <span className="hidden max-w-[8rem] truncate text-sm font-medium text-ink 2xl:block">
                        {user?.name}
                      </span>
                      <ChevronDown
                        size={16}
                        className={cn(
                          "hidden text-ink-subtle transition-transform md:block",
                          userMenuOpen && "rotate-180"
                        )}
                      />
                    </button>

                    {userMenuOpen && (
                      <div className={cn(panelClass, "sm:w-72")} role="menu">
                        <div className="border-b border-line px-4 py-4">
                          <div className="flex items-center gap-3">
                            <Avatar
                              src={getAvatarUrl(user?.profile?.avatar)}
                              name={user?.name}
                              size="lg"
                            />
                            <div className="min-w-0 flex-1">
                              <p className="truncate font-semibold text-ink">
                                {user?.name}
                              </p>
                              <p className="truncate text-xs text-ink-muted">
                                {user?.email}
                              </p>
                              <div className="mt-1.5">
                                <Badge variant={user?.role === "admin" ? "danger" : "brand"}>
                                  {roleLabel}
                                </Badge>
                              </div>
                            </div>
                          </div>
                        </div>

                        <div className="p-1.5">
                          <Link
                            to="/profile"
                            role="menuitem"
                            className={menuItemClass}
                            onClick={() => setUserMenuOpen(false)}
                          >
                            <User size={16} className="text-ink-subtle" />
                            <span>Profile</span>
                          </Link>

                          <Link
                            to="/messages"
                            role="menuitem"
                            className={menuItemClass}
                            onClick={() => setUserMenuOpen(false)}
                          >
                            <MessageSquare size={16} className="text-ink-subtle" />
                            <span>Messages</span>
                          </Link>

                          <Link
                            to="/settings"
                            role="menuitem"
                            className={menuItemClass}
                            onClick={() => setUserMenuOpen(false)}
                          >
                            <Settings size={16} className="text-ink-subtle" />
                            <span>Settings</span>
                          </Link>

                          <Link
                            to="/settings/security"
                            role="menuitem"
                            className={menuItemClass}
                            onClick={() => setUserMenuOpen(false)}
                          >
                            <ShieldCheck size={16} className="text-brand-600" />
                            <span>Security</span>
                          </Link>

                          {user?.role === "admin" && (
                            <Link
                              to="/admin"
                              role="menuitem"
                              className={menuItemClass}
                              onClick={() => setUserMenuOpen(false)}
                            >
                              <Shield size={16} className="text-accent-600" />
                              <span>Admin console</span>
                            </Link>
                          )}
                        </div>

                        <div className="border-t border-line p-1.5">
                          <button
                            type="button"
                            role="menuitem"
                            onClick={() => {
                              logout();
                              setUserMenuOpen(false);
                            }}
                            className={cn(menuItemClass, "text-accent-700 hover:bg-accent-50 focus-visible:bg-accent-50")}
                          >
                            <LogOut size={16} />
                            <span>Log out</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </>
              ) : (
                <div className="hidden items-center gap-2 md:flex">
                  <Button as={Link} to="/login" variant="ghost">
                    Log in
                  </Button>
                  <Button as={Link} to="/signup">
                    Sign up
                  </Button>
                </div>
              )}

              {/* Mobile Menu Button */}
              <IconButton
                label={mobileOpen ? "Close menu" : "Open menu"}
                className="lg:hidden"
                aria-expanded={mobileOpen}
                onClick={() => setMobileOpen(!mobileOpen)}
              >
                {mobileOpen ? <X size={22} /> : <Menu size={22} />}
              </IconButton>
            </div>
          </div>
        </div>

        {/* Mobile Menu */}
        {mobileOpen && (
          <div className="max-h-[calc(100vh-4rem)] overflow-y-auto border-t border-line bg-white motion-safe:animate-fade-in lg:hidden">
            <div className="mx-auto max-w-7xl space-y-1 px-4 py-4 sm:px-6">
              {/* Mobile Search */}
              <div className="mb-3 md:hidden">
                <SearchBar placeholder="Search…" compact />
              </div>

              <NavLink
                to="/"
                end
                className={mobileLinkClass}
                onClick={() => setMobileOpen(false)}
              >
                <Home size={18} className="text-ink-subtle" />
                Home
              </NavLink>

              <NavLink
                to="/gigs"
                className={mobileLinkClass}
                onClick={() => setMobileOpen(false)}
              >
                <Layers size={18} className="text-ink-subtle" />
                Gigs
              </NavLink>

              <NavLink
                to="/feed"
                className={mobileLinkClass}
                onClick={() => setMobileOpen(false)}
              >
                <Rss size={18} className="text-ink-subtle" />
                Feed
              </NavLink>

              {user?.role === "seller" && (
                <>
                  <NavLink
                    to="/jobs"
                    className={mobileLinkClass}
                    onClick={() => setMobileOpen(false)}
                  >
                    <Briefcase size={18} className="text-ink-subtle" />
                    Find Work
                  </NavLink>
                  <NavLink
                    to="/seller-dashboard"
                    className={mobileLinkClass}
                    onClick={() => setMobileOpen(false)}
                  >
                    <LayoutDashboard size={18} className="text-ink-subtle" />
                    My Gigs
                  </NavLink>
                </>
              )}

              {user?.role === "buyer" && (
                <>
                  <NavLink
                    to="/post-job"
                    className={mobileLinkClass}
                    onClick={() => setMobileOpen(false)}
                  >
                    <PlusCircle size={18} className="text-ink-subtle" />
                    Post Job
                  </NavLink>
                  <NavLink
                    to="/client-dashboard"
                    className={mobileLinkClass}
                    onClick={() => setMobileOpen(false)}
                  >
                    <LayoutDashboard size={18} className="text-ink-subtle" />
                    My Jobs
                  </NavLink>
                </>
              )}

              {user && (
                <>
                  <NavLink
                    to="/orders"
                    className={mobileLinkClass}
                    onClick={() => setMobileOpen(false)}
                  >
                    <Package size={18} className="text-ink-subtle" />
                    Orders
                  </NavLink>

                  <div className="my-3 border-t border-line" />
                  <p className="px-3 pb-1 text-xs font-semibold uppercase tracking-wider text-ink-subtle">
                    Account
                  </p>

                  <NavLink
                    to="/profile"
                    className={mobileLinkClass}
                    onClick={() => setMobileOpen(false)}
                  >
                    <User size={18} className="text-ink-subtle" />
                    Profile
                  </NavLink>
                  <NavLink
                    to="/messages"
                    className={mobileLinkClass}
                    onClick={() => setMobileOpen(false)}
                  >
                    <MessageSquare size={18} className="text-ink-subtle" />
                    Messages
                  </NavLink>
                  <NavLink
                    to="/settings"
                    end
                    className={mobileLinkClass}
                    onClick={() => setMobileOpen(false)}
                  >
                    <Settings size={18} className="text-ink-subtle" />
                    Settings
                  </NavLink>
                  <NavLink
                    to="/settings/security"
                    className={mobileLinkClass}
                    onClick={() => setMobileOpen(false)}
                  >
                    <ShieldCheck size={18} className="text-brand-600" />
                    Security
                  </NavLink>
                  {user?.role === "admin" && (
                    <NavLink
                      to="/admin"
                      className={mobileLinkClass}
                      onClick={() => setMobileOpen(false)}
                    >
                      <Shield size={18} className="text-accent-600" />
                      Admin console
                    </NavLink>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      logout();
                      setMobileOpen(false);
                    }}
                    className="flex w-full items-center gap-3 rounded-lg px-3 py-2.5 text-left text-sm font-medium text-accent-700 transition-colors hover:bg-accent-50"
                  >
                    <LogOut size={18} />
                    Log out
                  </button>
                </>
              )}

              {!user && (
                <NavLink
                  to="/security"
                  className={mobileLinkClass}
                  onClick={() => setMobileOpen(false)}
                >
                  <ShieldCheck size={18} className="text-brand-600" />
                  How we protect you
                </NavLink>
              )}

              {!user && (
                <div className="grid grid-cols-2 gap-2 pt-3">
                  <Button
                    as={Link}
                    to="/login"
                    variant="outline"
                    onClick={() => setMobileOpen(false)}
                  >
                    Log in
                  </Button>
                  <Button
                    as={Link}
                    to="/signup"
                    onClick={() => setMobileOpen(false)}
                  >
                    Sign up
                  </Button>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Upcoming Meetings Panel */}
        <UpcomingMeetingsPanel
          show={meetingsOpen}
          onClose={() => setMeetingsOpen(false)}
        />

        {/* Incoming Call Notification */}
        {incomingCall && (
          <div
            className="fixed bottom-4 right-4 z-[70] w-[calc(100vw-2rem)] max-w-sm rounded-2xl border border-line bg-white p-4 shadow-overlay motion-safe:animate-slide-in-right"
            role="alertdialog"
            aria-label={`Incoming ${incomingCall.callType} call`}
          >
            <div className="mb-4 flex items-center gap-3">
              <span className="relative flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-100">
                <span className="absolute inset-0 rounded-full bg-brand-200/60 motion-safe:animate-ping" />
                {incomingCall.callType === "video" ? (
                  <Video className="relative" size={22} />
                ) : (
                  <Phone className="relative" size={22} />
                )}
              </span>
              <div className="min-w-0 flex-1">
                <h4 className="font-display font-semibold capitalize text-ink">
                  Incoming {incomingCall.callType} call
                </h4>
                <p className="text-sm text-ink-muted">From a conversation</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              <Button
                variant="danger-outline"
                onClick={handleRejectCall}
                leftIcon={<PhoneOff size={16} />}
              >
                Decline
              </Button>
              <Button
                onClick={() => handleAcceptCall(incomingCall)}
                leftIcon={<Phone size={16} />}
              >
                Accept
              </Button>
            </div>
          </div>
        )}
      </nav>
    </>
  );
}
