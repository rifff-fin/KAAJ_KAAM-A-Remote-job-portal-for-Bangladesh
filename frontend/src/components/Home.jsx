import React, { useState, useEffect } from "react";
import { Link } from "react-router-dom";
import {
  Briefcase, Shield, ShieldCheck, MessageSquare, Star, CheckCircle2, Users, Code2, Palette, Video,
  FileText, Sparkles, Globe2, Clock, Wallet, ArrowRight, ChevronRight, Lock, KeyRound, Fingerprint,
  FileLock2, BadgeCheck, Scale, Banknote,
} from "lucide-react";
import { motion } from "framer-motion";
import { formatDistanceToNow } from "date-fns";
import API from "../api";
import { AUTH_CHANGE_EVENT, getUser } from "../utils/auth";
import SearchBar from "./SearchBar";
import { Avatar, Badge, Button, cn } from "./ui";

// Shared entrance animation for sections (framer-motion respects reduced-motion via MotionConfig defaults).
const reveal = {
  initial: { opacity: 0, y: 16 },
  whileInView: { opacity: 1, y: 0 },
  viewport: { once: true, margin: "-60px" },
  transition: { duration: 0.45, ease: "easeOut" },
};

function SectionHeading({ eyebrow, title, subtitle, align = "center" }) {
  return (
    <motion.div {...reveal} className={cn("mb-10 max-w-2xl sm:mb-12", align === "center" && "mx-auto text-center")}>
      {eyebrow && <p className="text-xs font-semibold uppercase tracking-wider text-brand-600">{eyebrow}</p>}
      <h2 className="mt-2 font-display text-3xl font-bold tracking-tight text-ink sm:text-4xl">{title}</h2>
      {subtitle && <p className="mt-3 text-base text-ink-muted sm:text-lg">{subtitle}</p>}
    </motion.div>
  );
}

const timeAgo = (date) => (date ? formatDistanceToNow(new Date(date), { addSuffix: true }) : "");

const taka = (amount) => `৳${Number(amount || 0).toLocaleString()}`;

const activityText = ({ type, name, title }) => ({
  hired: `${name} was hired for "${title}"`,
  paid: `${name} was hired for "${title}", payment secured`,
  completed: `${name} completed "${title}"`,
  gig: `${name} published "${title}"`,
  job: `${name} posted "${title}"`,
}[type]);

export default function Home() {
  const [user, setUser] = useState(getUser());
  // Real jobs, gigs, feed posts, reviews and totals (null until loaded)
  const [home, setHome] = useState(null);

  useEffect(() => {
    let active = true;
    API.get("/home")
      .then(({ data }) => { if (active) setHome(data); })
      .catch((err) => console.error("Landing page data error:", err));
    return () => { active = false; };
  }, []);

  const gigCount = (category) => {
    if (!home) return "Browse gigs";
    const n = home.categories[category] || 0;
    return n === 0 ? "No gigs yet" : `${n} ${n === 1 ? "gig" : "gigs"}`;
  };

  const categories = [
    { name: "Web Development", icon: Code2, count: gigCount("web") },
    { name: "Graphic Design", icon: Palette, count: gigCount("design") },
    { name: "Video Editing", icon: Video, count: gigCount("video") },
    { name: "Writing", icon: FileText, count: gigCount("writing") },
  ];

  const howItWorks = {
    clients: [
      { step: "1", title: "Post a job", desc: "Describe what you need" },
      { step: "2", title: "Choose freelancer", desc: "Review proposals & hire" },
      { step: "3", title: "Pay safely", desc: "Funds held in escrow" },
      { step: "4", title: "Get work done", desc: "Approve & release payment" },
    ],
    freelancers: [
      { step: "1", title: "Create gig", desc: "Showcase your skills" },
      { step: "2", title: "Get orders", desc: "Clients find & hire you" },
      { step: "3", title: "Deliver work", desc: "Complete the project" },
      { step: "4", title: "Get paid", desc: "Receive your earnings" },
    ],
  };

  const localFeatures = [
    { icon: Banknote, title: "Local Payments", desc: "Made for how Bangladesh pays", points: ["bKash and Nagad options", "Card and bank transfer options", "Prices in taka (৳)", "Emailed code for every payment"] },
    { icon: Clock, title: "Bangladesh Time", desc: "Working hours aligned", points: ["Bangladesh clock in the menu", "Meeting scheduling", "Meeting reminders", "Due date on every paid order"] },
    { icon: Globe2, title: "Easy to Use", desc: "Simple on any screen", points: ["Works on phones", "Search jobs, gigs and people", "Clear order status", "Community feed"] },
    { icon: Users, title: "Local Talent", desc: "Freelancers from Bangladesh", points: ["Profiles with skills", "Gigs with clear prices", "Reviews after each order", "Message before you hire"] },
  ];

  const whyChoose = [
    { icon: BadgeCheck, title: "Know Who You Hire", desc: "See a freelancer's work before you decide.", points: ["Email confirmed at sign-up", "Public profile and gigs", "Ratings from real orders", "Proposals with price and time"] },
    { icon: Shield, title: "Secure Payments", desc: "Payment is held until the work is done.", points: ["Held until the order is completed", "Reject a delivery and ask for changes", "Emailed code for every payment", "Payment details stored encrypted"] },
    { icon: MessageSquare, title: "Real-time Chat", desc: "Communicate instantly with clients or freelancers.", points: ["Instant messaging", "File sharing", "Live notifications", "Messages encrypted at rest"] },
  ];

  const securityPoints = [
    { icon: FileLock2, title: "What you write", desc: "Posts, jobs, gigs, messages and reviews are encrypted with RSA-2048-OAEP before they reach the database." },
    { icon: Fingerprint, title: "Who you are", desc: "Your name, email, phone and location are encrypted with elliptic-curve ElGamal (secp256k1)." },
    { icon: ShieldCheck, title: "Tamper-evident", desc: "Every protected value carries an HMAC-SHA256 tag, so silent changes are detected." },
    { icon: KeyRound, title: "Strong sign-in", desc: "Passwords are salted and hashed with PBKDF2, with optional two-factor codes from your authenticator app." },
  ];

  useEffect(() => {
    const handleAuthChange = () => {
      setUser(getUser());
    };

    window.addEventListener(AUTH_CHANGE_EVENT, handleAuthChange);

    return () => {
      window.removeEventListener(AUTH_CHANGE_EVENT, handleAuthChange);
    };
  }, []);

  const statItems = [
    { label: "Active freelancers", value: home?.stats.freelancers.toLocaleString() },
    { label: "Jobs posted", value: home?.stats.jobs.toLocaleString() },
    { label: "Live gigs", value: home?.stats.gigs.toLocaleString() },
    { label: "Paid by clients", value: home && taka(home.stats.paid) },
  ];

  return (
    <div className="bg-white">
      {/* HERO */}
      <section className="relative overflow-hidden border-b border-line bg-gradient-to-b from-brand-50/70 via-white to-white">
        <div className="pointer-events-none absolute inset-0 bg-dot-grid [mask-image:radial-gradient(ellipse_at_top,black_30%,transparent_70%)]" aria-hidden="true" />
        <div className="relative mx-auto grid max-w-7xl grid-cols-1 items-center gap-12 px-4 pb-16 pt-12 sm:px-6 sm:pt-16 lg:grid-cols-[1.15fr_1fr] lg:gap-12 xl:gap-16 lg:px-8 lg:pb-24 lg:pt-20">
          <motion.div
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.6, ease: "easeOut" }}
          >
            <Link
              to="/security"
              className="group inline-flex items-center gap-2 rounded-full border border-brand-200 bg-white py-1 pl-1 pr-3 text-xs font-medium text-brand-800 shadow-sm transition-colors hover:border-brand-300"
            >
              <span className="inline-flex items-center gap-1 rounded-full bg-brand-600 px-2 py-0.5 text-white">
                <Lock size={11} /> New
              </span>
              Your data is now encrypted at rest
              <ChevronRight size={14} className="transition-transform group-hover:translate-x-0.5" />
            </Link>

            <h1 className="mt-6 font-display text-4xl font-extrabold leading-[1.08] tracking-tight text-ink sm:text-5xl xl:text-6xl">
              Find talent.{" "}
              <span className="text-brand-600">Get work.</span>
              <br className="hidden sm:block" /> Build your career.
            </h1>

            <p className="mt-5 max-w-xl text-lg leading-relaxed text-ink-muted">
              The easiest way to hire skilled freelancers or find remote jobs across Bangladesh.
            </p>

            <div className="mt-8 max-w-xl">
              <SearchBar placeholder="Search for services, freelancers, jobs..." />
            </div>

            <div className="mt-6 flex flex-wrap gap-3">
              {!user ? (
                <>
                  <Button as={Link} to="/signup?role=buyer" size="lg" rightIcon={<ArrowRight size={18} />}>
                    Hire Talent
                  </Button>
                  <Button as={Link} to="/signup?role=seller" size="lg" variant="outline" rightIcon={<ArrowRight size={18} />}>
                    Start Freelancing
                  </Button>
                </>
              ) : (
                <Button
                  as={Link}
                  to={user.role === "seller" ? "/seller-dashboard" : "/client-dashboard"}
                  size="lg"
                  rightIcon={<ArrowRight size={18} />}
                >
                  Go to Dashboard
                </Button>
              )}
            </div>

            <ul className="mt-8 flex flex-wrap gap-x-6 gap-y-2 text-sm text-ink-muted">
              {["Escrow-protected payments", "bKash & Nagad", "Encrypted messages"].map((t) => (
                <li key={t} className="inline-flex items-center gap-1.5">
                  <CheckCircle2 size={16} className="text-brand-600" /> {t}
                </li>
              ))}
            </ul>
          </motion.div>

          {/* Latest open job, latest feed post and the total paid by clients */}
          {home && (
          <motion.div
            className="relative mx-auto hidden w-full max-w-md md:block"
            initial={{ opacity: 0, y: 24 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: 0.7, delay: 0.1, ease: "easeOut" }}
          >
            <div className="absolute -inset-6 -z-10 rounded-[2rem] bg-gradient-to-br from-brand-100 via-brand-50 to-transparent blur-2xl" aria-hidden="true" />

            {/* Job card */}
            {home.job && (
            <Link to="/jobs" className="block rounded-2xl border border-line bg-white p-5 pb-7 shadow-raised transition-colors hover:border-brand-200">
              <div className="flex items-start justify-between gap-3">
                <div className="flex min-w-0 items-center gap-3">
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-brand-50 text-brand-700">
                    <Briefcase size={18} />
                  </span>
                  <div className="min-w-0">
                    <p className="truncate font-display font-semibold text-ink">{home.job.title}</p>
                    <p className="truncate text-xs text-ink-subtle">
                      Posted {timeAgo(home.job.createdAt)}{home.job.postedBy && ` by ${home.job.postedBy.name}`}
                    </p>
                  </div>
                </div>
                <Badge variant="success" dot>Open</Badge>
              </div>
              <p className="mt-3 line-clamp-2 text-sm text-ink-muted">{home.job.description}</p>
              {home.job.skills.length > 0 && (
                <div className="mt-4 flex flex-wrap gap-1.5">
                  {home.job.skills.slice(0, 4).map((s) => (
                    <span key={s} className="rounded-md bg-surface-sunken px-2 py-0.5 text-xs font-medium text-ink-muted">{s}</span>
                  ))}
                </div>
              )}
              <div className="mt-4 flex items-center justify-between border-t border-line pt-4">
                <span className="font-display text-lg font-bold text-ink">{taka(home.job.budget)}</span>
                <span className="inline-flex items-center gap-1 text-xs font-medium text-ink-muted">
                  <Users size={14} /> {home.job.applicants} {home.job.applicants === 1 ? "proposal" : "proposals"}
                </span>
              </div>
            </Link>
            )}

            {/* Latest feed post */}
            {home.post && (
            <Link to="/feed" className="relative -mt-3 ml-10 mr-[-1rem] block rounded-2xl border border-line bg-white p-4 pb-8 shadow-raised transition-colors hover:border-brand-200">
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  <Avatar src={home.post.author.avatar} name={home.post.author.name} size="sm" />
                  <span className="truncate text-sm font-semibold text-ink">{home.post.author.name}</span>
                </div>
                <Badge variant="brand" icon={<MessageSquare size={11} />}>From the feed</Badge>
              </div>
              <p className="mt-3 line-clamp-3 rounded-2xl rounded-tl-sm bg-surface-sunken px-3 py-2 text-sm text-ink">{home.post.body}</p>
            </Link>
            )}

            {/* Total paid by clients */}
            {home.stats.paid > 0 && (
            <div className="relative -mt-5 ml-[-1.5rem] flex w-fit items-center gap-3 rounded-xl border border-line bg-white px-4 py-3 shadow-raised">
              <span className="flex h-9 w-9 items-center justify-center rounded-full bg-brand-600 text-white">
                <Wallet size={16} />
              </span>
              <div>
                <p className="text-xs text-ink-subtle">Paid by clients</p>
                <p className="font-display text-sm font-bold text-ink">{taka(home.stats.paid)}</p>
              </div>
            </div>
            )}
          </motion.div>
          )}
        </div>
      </section>

      {/* LIVE ACTIVITY */}
      {home?.activity.length > 0 && (
      <section className="border-b border-line bg-surface-muted" aria-label="Recent activity">
        <div className="mx-auto flex max-w-7xl flex-col gap-3 px-4 py-4 sm:px-6 md:flex-row md:items-center md:gap-8 lg:px-8">
          <span className="inline-flex shrink-0 items-center gap-2 text-xs font-semibold uppercase tracking-wider text-brand-700">
            <span className="relative flex h-2 w-2">
              <span className="absolute inline-flex h-full w-full rounded-full bg-brand-400 opacity-60 motion-safe:animate-ping" />
              <span className="relative inline-flex h-2 w-2 rounded-full bg-brand-500" />
            </span>
            Live
          </span>
          <div className="flex flex-1 flex-col gap-2 sm:flex-row sm:flex-wrap sm:gap-x-8">
            {home.activity.map((activity, idx) => (
              <motion.p
                key={idx}
                initial={{ opacity: 0, x: -12 }}
                animate={{ opacity: 1, x: 0 }}
                transition={{ delay: idx * 0.15 }}
                className="text-sm text-ink"
              >
                <span className="font-medium">{activityText(activity)}</span>
                <span className="ml-2 text-xs text-ink-subtle">{timeAgo(activity.at)}</span>
              </motion.p>
            ))}
          </div>
        </div>
      </section>
      )}

      {/* STATS */}
      <section className="border-b border-line bg-white">
        <div className="mx-auto grid max-w-7xl grid-cols-2 px-4 sm:px-6 md:grid-cols-4 lg:px-8">
          {statItems.map((s, i) => (
            <div
              key={s.label}
              className={cn(
                "px-4 py-8 text-center",
                i % 2 === 1 && "border-l border-line",
                i >= 2 && "border-t border-line md:border-t-0",
                i === 2 && "md:border-l"
              )}
            >
              <div className="font-display text-3xl font-extrabold tracking-tight text-ink tabular-nums sm:text-4xl">{s.value || "–"}</div>
              <div className="mt-1 text-sm text-ink-muted">{s.label}</div>
            </div>
          ))}
        </div>
      </section>

      {/* CATEGORIES */}
      <section className="bg-surface-muted py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading eyebrow="Explore" title="Browse by category" subtitle="Services our freelancers offer right now" />

          <div className="grid grid-cols-2 gap-3 sm:gap-4 lg:grid-cols-4">
            {categories.map((cat, idx) => (
              <motion.div
                key={idx}
                initial={{ opacity: 0, y: 12 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: idx * 0.05 }}
              >
                <Link
                  to="/gigs"
                  className="group flex h-full flex-col rounded-xl border border-line bg-white p-5 shadow-card transition-all hover:-translate-y-0.5 hover:border-brand-200 hover:shadow-raised focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500"
                >
                  <span className="flex h-11 w-11 items-center justify-center rounded-xl bg-brand-50 text-brand-700 ring-1 ring-inset ring-brand-100 transition-colors group-hover:bg-brand-600 group-hover:text-white">
                    <cat.icon className="h-5 w-5" />
                  </span>
                  <h3 className="mt-4 text-sm font-semibold text-ink">{cat.name}</h3>
                  <p className="mt-0.5 flex items-center gap-1 text-xs text-ink-subtle">
                    {cat.count}
                    <ArrowRight size={12} className="opacity-0 transition-opacity group-hover:opacity-100" />
                  </p>
                </Link>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* HOW IT WORKS */}
      <section id="how-it-works" className="scroll-mt-20 bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading eyebrow="How it works" title="From idea to paid, in four steps" />

          <div className="mx-auto grid max-w-5xl gap-6 md:grid-cols-2">
            {[
              { title: "For Clients", icon: Users, items: howItWorks.clients },
              { title: "For Freelancers", icon: Briefcase, items: howItWorks.freelancers },
            ].map((group) => (
              <motion.div key={group.title} {...reveal} className="rounded-2xl border border-line bg-surface-muted/60 p-6 sm:p-8">
                <h3 className="flex items-center gap-2.5 font-display text-xl font-bold text-ink">
                  <span className="flex h-9 w-9 items-center justify-center rounded-lg bg-white text-brand-700 shadow-card ring-1 ring-line">
                    <group.icon className="h-5 w-5" />
                  </span>
                  {group.title}
                </h3>
                <ol className="relative mt-6 space-y-5">
                  <span className="absolute bottom-4 left-[17px] top-4 w-px bg-line-strong" aria-hidden="true" />
                  {group.items.map((item, idx) => (
                    <li key={idx} className="relative flex items-start gap-4">
                      <span className="relative z-10 flex h-9 w-9 shrink-0 items-center justify-center rounded-full bg-brand-600 font-display text-sm font-bold text-white ring-4 ring-surface-muted">
                        {item.step}
                      </span>
                      <div className="pt-1">
                        <h4 className="font-semibold text-ink">{item.title}</h4>
                        <p className="text-sm text-ink-muted">{item.desc}</p>
                      </div>
                    </li>
                  ))}
                </ol>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* BUILT FOR BANGLADESH */}
      <section className="border-y border-line bg-surface-muted py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading
            eyebrow="Local first"
            title={<>Built for Bangladesh <span className="ml-1 inline-block h-3 w-3 rounded-full bg-accent-500 align-middle" aria-hidden="true" /></>}
            subtitle="Payments, hours and language that fit how people here actually work."
          />
          <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {localFeatures.map((f) => (
              <motion.div key={f.title} {...reveal} className="rounded-xl border border-line bg-white p-6 shadow-card">
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                  <f.icon className="h-5 w-5" />
                </span>
                <h3 className="mt-4 font-semibold text-ink">{f.title}</h3>
                <p className="text-sm text-ink-muted">{f.desc}</p>
                <ul className="mt-4 space-y-1.5 border-t border-line pt-4">
                  {f.points.map((p) => (
                    <li key={p} className="flex items-center gap-2 text-sm text-ink-muted">
                      <CheckCircle2 size={14} className="shrink-0 text-brand-600" /> {p}
                    </li>
                  ))}
                </ul>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* WHY CHOOSE */}
      <section className="bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading eyebrow="Why KAAJ KAAM" title="A marketplace you can trust" />
          <div className="grid gap-6 md:grid-cols-3">
            {whyChoose.map((f) => (
              <motion.div key={f.title} {...reveal} className="flex flex-col rounded-2xl border border-line bg-white p-6 shadow-card sm:p-8">
                <span className="flex h-12 w-12 items-center justify-center rounded-xl bg-brand-600 text-white shadow-sm">
                  <f.icon className="h-6 w-6" />
                </span>
                <h3 className="mt-5 font-display text-xl font-semibold text-ink">{f.title}</h3>
                <p className="mt-1 text-ink-muted">{f.desc}</p>
                <ul className="mt-5 grid grid-cols-1 gap-2">
                  {f.points.map((p) => (
                    <li key={p} className="flex items-center gap-2 text-sm text-ink">
                      <CheckCircle2 size={16} className="shrink-0 text-brand-600" /> {p}
                    </li>
                  ))}
                </ul>
              </motion.div>
            ))}
          </div>
        </div>
      </section>

      {/* SECURITY / TRUST */}
      <section className="relative overflow-hidden bg-brand-950 py-16 text-white sm:py-20">
        <div className="pointer-events-none absolute inset-0 opacity-40 [background-image:radial-gradient(rgba(255,255,255,0.08)_1px,transparent_1px)] [background-size:22px_22px]" aria-hidden="true" />
        <div className="relative mx-auto grid max-w-7xl gap-x-12 gap-y-10 px-4 sm:px-6 lg:grid-cols-[1fr_1.3fr] lg:px-8">
          <motion.div {...reveal}>
            <span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1 text-xs font-semibold text-brand-100 ring-1 ring-inset ring-white/15">
              <ShieldCheck size={14} /> Your safety is our priority
            </span>
            <h2 className="mt-4 font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">
              Your data is encrypted at rest. Not just in transit.
            </h2>
            <p className="mt-4 text-lg leading-relaxed text-brand-100/90">
              Even if someone copied our database, your profile, messages and posts would be unreadable without the keys.
            </p>
            <div className="mt-8 flex flex-wrap gap-3">
              <Button as={Link} to="/security" variant="inverse" size="lg" rightIcon={<ArrowRight size={18} />}>
                How we protect your data
              </Button>
            </div>
          </motion.div>

          <div className="grid gap-4 sm:grid-cols-2">
            {securityPoints.map((p, i) => (
              <motion.div
                key={p.title}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: i * 0.08 }}
                className="rounded-2xl bg-white/[0.06] p-6 ring-1 ring-inset ring-white/10"
              >
                <span className="flex h-10 w-10 items-center justify-center rounded-lg bg-brand-500/20 text-brand-200 ring-1 ring-inset ring-brand-400/30">
                  <p.icon size={20} />
                </span>
                <h3 className="mt-4 font-display text-lg font-semibold text-white">{p.title}</h3>
                <p className="mt-1.5 text-sm leading-relaxed text-brand-100/85">{p.desc}</p>
              </motion.div>
            ))}
          </div>
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-3 lg:col-span-2">
            {[
              { icon: Scale, title: "Delivery Review", desc: "Ask for changes before you accept" },
              { icon: Shield, title: "Escrow Protection", desc: "Payment held until the order is completed" },
              { icon: BadgeCheck, title: "Verified Email Addresses", desc: "Every account confirms an emailed code" },
            ].map((s) => (
              <div key={s.title} className="flex items-start gap-3 rounded-xl bg-white/5 p-3 ring-1 ring-inset ring-white/10">
                <s.icon size={18} className="mt-0.5 shrink-0 text-brand-300" />
                <div>
                  <p className="text-sm font-semibold text-white">{s.title}</p>
                  <p className="text-xs text-brand-100/80">{s.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* REVIEWS (hidden until there are real ones) */}
      {home?.reviews.length > 0 && (
      <section className="bg-surface-muted py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <SectionHeading eyebrow="Reviews" title="What our users say" />
          <div className="mx-auto grid max-w-5xl gap-6 md:grid-cols-3">
            {home.reviews.map((item, idx) => (
              <motion.figure
                key={item._id}
                initial={{ opacity: 0, y: 16 }}
                whileInView={{ opacity: 1, y: 0 }}
                viewport={{ once: true }}
                transition={{ delay: idx * 0.08 }}
                className="flex flex-col rounded-2xl border border-line bg-white p-6 shadow-card"
              >
                <div className="flex gap-0.5" aria-label={`${item.rating} out of 5 stars`}>
                  {[...Array(item.rating)].map((_, i) => (
                    <Star key={i} className="h-4 w-4 fill-amber-400 text-amber-400" />
                  ))}
                </div>
                <blockquote className="mt-4 flex-1 text-lg leading-relaxed text-ink">"{item.comment}"</blockquote>
                <figcaption className="mt-6 flex items-center gap-3 border-t border-line pt-4">
                  <Avatar src={item.author.avatar} name={item.author.name} size="md" />
                  <div>
                    <p className="text-sm font-semibold text-ink">{item.author.name}</p>
                    <p className="text-xs text-ink-subtle">{item.role === "buyer" ? "Client" : "Freelancer"}</p>
                  </div>
                </figcaption>
              </motion.figure>
            ))}
          </div>
        </div>
      </section>
      )}

      {/* CTA */}
      <section className="bg-white py-16 sm:py-20">
        <div className="mx-auto max-w-7xl px-4 sm:px-6 lg:px-8">
          <motion.div
            {...reveal}
            className="relative overflow-hidden rounded-3xl bg-brand-700 px-6 py-12 text-center shadow-raised sm:px-12 sm:py-16"
          >
            <div className="pointer-events-none absolute -right-16 -top-16 h-64 w-64 rounded-full bg-brand-500/40 blur-3xl" aria-hidden="true" />
            <div className="pointer-events-none absolute -bottom-20 -left-10 h-64 w-64 rounded-full bg-brand-900/50 blur-3xl" aria-hidden="true" />
            <div className="relative">
              <h2 className="font-display text-3xl font-bold tracking-tight text-white sm:text-4xl">Ready to get started?</h2>
              <p className="mx-auto mt-4 max-w-xl text-lg text-brand-100">
                Post a job or publish your first gig in a few minutes.
              </p>
              <div className="mt-8 flex flex-wrap justify-center gap-3">
                <Button as={Link} to="/signup" variant="inverse" size="lg" rightIcon={<Sparkles size={18} />}>
                  Join now — it's free
                </Button>
                <Button
                  as={Link}
                  to="/gigs"
                  size="lg"
                  className="border border-white/30 bg-transparent text-white shadow-none hover:bg-white/10 active:bg-white/15"
                  rightIcon={<ChevronRight size={18} />}
                >
                  Browse services
                </Button>
              </div>
            </div>
          </motion.div>
        </div>
      </section>
    </div>
  );
}
