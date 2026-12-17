import React, { useState, useEffect, useRef } from 'react';
import { useNavigate } from 'react-router-dom';
import { Search, Briefcase, FileText, Users, X, ArrowRight } from 'lucide-react';
import API from '../api';
import { Avatar, Spinner, cn } from './ui';

export default function SearchBar({ placeholder = "Search for anything...", className = "", compact = false }) {
  const [query, setQuery] = useState('');
  const [suggestions, setSuggestions] = useState(null);
  const [showDropdown, setShowDropdown] = useState(false);
  const [loading, setLoading] = useState(false);
  const searchRef = useRef(null);
  const navigate = useNavigate();
  const debounceTimeout = useRef(null);

  // Close dropdown when clicking outside
  useEffect(() => {
    const handleClickOutside = (event) => {
      if (searchRef.current && !searchRef.current.contains(event.target)) {
        setShowDropdown(false);
      }
    };

    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  // Fetch suggestions when user types
  const fetchSuggestions = async (searchQuery) => {
    if (!searchQuery.trim()) {
      setSuggestions(null);
      setShowDropdown(false);
      return;
    }

    setLoading(true);
    try {
      const response = await API.get(`/search/suggestions?q=${encodeURIComponent(searchQuery)}`);
      if (response.data.success) {
        setSuggestions(response.data.suggestions);
        setShowDropdown(true);
      }
    } catch (error) {
      console.error('Error fetching suggestions:', error);
    } finally {
      setLoading(false);
    }
  };

  // Debounce search input
  const handleInputChange = (e) => {
    const value = e.target.value;
    setQuery(value);

    // Clear previous timeout
    if (debounceTimeout.current) {
      clearTimeout(debounceTimeout.current);
    }

    // Set new timeout
    debounceTimeout.current = setTimeout(() => {
      fetchSuggestions(value);
    }, 300);
  };

  // Handle enter key
  const handleKeyPress = (e) => {
    if (e.key === 'Enter' && query.trim()) {
      setShowDropdown(false);
      navigate(`/search?q=${encodeURIComponent(query.trim())}`);
    }
  };

  // Handle suggestion click
  const handleSuggestionClick = (suggestion) => {
    setShowDropdown(false);
    setQuery('');

    if (suggestion.type === 'user') {
      navigate(`/profile/${suggestion.id}`);
    } else if (suggestion.type === 'gig') {
      navigate(`/gig/${suggestion.id}`);
    } else if (suggestion.type === 'job') {
      navigate(`/jobs?id=${suggestion.id}`);
    } else if (suggestion.type === 'post') {
      navigate(`/feed?post=${suggestion.id}`);
    }
  };

  // Handle search button click
  const handleSearch = () => {
    if (query.trim()) {
      setShowDropdown(false);
      navigate(`/search?q=${encodeURIComponent(query.trim())}`);
    }
  };

  // Clear search
  const handleClear = () => {
    setQuery('');
    setSuggestions(null);
    setShowDropdown(false);
  };

  const hasSuggestions = suggestions && (
    suggestions.users?.length > 0 || 
    suggestions.gigs?.length > 0 || 
    suggestions.jobs?.length > 0
  );

  const sectionLabel = "flex items-center gap-2 px-4 pb-1 pt-2 text-[11px] font-semibold uppercase tracking-wider text-ink-subtle";
  const rowClass = "flex w-full items-center gap-3 px-4 py-2 text-left transition-colors hover:bg-surface-muted focus:bg-surface-muted focus:outline-none";

  return (
    <div ref={searchRef} className={`relative ${className}`}>
      <div
        className={cn(
          "group flex items-center rounded-full border bg-white transition-all",
          "border-line-strong focus-within:border-brand-500 focus-within:ring-4 focus-within:ring-brand-100",
          compact ? "h-10" : "h-12 shadow-card sm:h-14"
        )}
      >
        <Search className={cn("shrink-0 text-ink-subtle group-focus-within:text-brand-600", compact ? "ml-3.5 h-4 w-4" : "ml-4 h-5 w-5")} aria-hidden="true" />
        <input
          type="text"
          value={query}
          onChange={handleInputChange}
          onKeyPress={handleKeyPress}
          onFocus={() => query.trim() && hasSuggestions && setShowDropdown(true)}
          placeholder={placeholder}
          aria-label={placeholder}
          className={cn(
            "min-w-0 flex-1 bg-transparent px-3 text-ink outline-none placeholder:text-ink-subtle",
            compact ? "text-sm" : "text-base"
          )}
        />
        {loading && <Spinner size="sm" className="mr-2 text-brand-600" />}
        {query && (
          <button
            type="button"
            onClick={handleClear}
            aria-label="Clear search"
            className="mr-1 rounded-full p-1.5 text-ink-subtle transition-colors hover:bg-surface-sunken hover:text-ink"
          >
            <X className="h-4 w-4" />
          </button>
        )}
        <button
          type="button"
          onClick={handleSearch}
          className={cn(
            "shrink-0 rounded-full bg-brand-600 font-medium text-white transition-colors hover:bg-brand-700 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 focus-visible:ring-offset-2",
            compact ? "mr-1 hidden h-8 px-4 text-sm sm:inline-flex sm:items-center" : "mr-1.5 h-9 px-5 text-sm sm:h-11 sm:px-6"
          )}
        >
          Search
        </button>
      </div>

      {/* Dropdown Suggestions */}
      {showDropdown && (
        <div className="absolute left-0 right-0 top-full z-[60] mt-2 max-h-[26rem] overflow-y-auto rounded-xl border border-line bg-white py-1 shadow-overlay scrollbar-thin motion-safe:animate-scale-in">
          {loading ? (
            <div className="flex items-center justify-center gap-2 p-5 text-sm text-ink-muted">
              <Spinner size="sm" className="text-brand-600" /> Searching…
            </div>
          ) : hasSuggestions ? (
            <div className="py-1">
              {/* Users */}
              {suggestions.users?.length > 0 && (
                <div className="mb-1">
                  <div className={sectionLabel}>
                    <Users className="h-3.5 w-3.5" />
                    People
                  </div>
                  {suggestions.users.map((user) => (
                    <button
                      type="button"
                      key={user.id}
                      onClick={() => handleSuggestionClick(user)}
                      className={rowClass}
                    >
                      <Avatar src={user.avatar} name={user.name} size="sm" />
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink">{user.name}</p>
                        <p className="text-xs capitalize text-ink-subtle">{user.role}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {/* Gigs */}
              {suggestions.gigs?.length > 0 && (
                <div className="mb-1">
                  <div className={sectionLabel}>
                    <Briefcase className="h-3.5 w-3.5" />
                    Gigs
                  </div>
                  {suggestions.gigs.map((gig) => (
                    <button
                      type="button"
                      key={gig.id}
                      onClick={() => handleSuggestionClick(gig)}
                      className={rowClass}
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-surface-sunken">
                        {gig.image ? (
                          <img src={gig.image} alt="" className="h-full w-full object-cover" />
                        ) : (
                          <Briefcase className="h-4 w-4 text-ink-subtle" />
                        )}
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink">{gig.title}</p>
                        <p className="text-xs text-ink-subtle">Gig</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {/* Jobs */}
              {suggestions.jobs?.length > 0 && (
                <div>
                  <div className={sectionLabel}>
                    <FileText className="h-3.5 w-3.5" />
                    Jobs
                  </div>
                  {suggestions.jobs.map((job) => (
                    <button
                      type="button"
                      key={job.id}
                      onClick={() => handleSuggestionClick(job)}
                      className={rowClass}
                    >
                      <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-brand-50 text-brand-700">
                        <FileText className="h-4 w-4" />
                      </div>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-sm font-medium text-ink">{job.title}</p>
                        <p className="text-xs font-medium text-ink-subtle tabular-nums">৳{job.budget.toLocaleString()}</p>
                      </div>
                    </button>
                  ))}
                </div>
              )}

              {/* View all results */}
              <button
                type="button"
                onClick={handleSearch}
                className="mt-1 flex w-full items-center justify-center gap-1.5 border-t border-line px-4 py-3 text-sm font-medium text-brand-700 transition-colors hover:bg-brand-50"
              >
                View all results for "{query}"
                <ArrowRight className="h-4 w-4" />
              </button>
            </div>
          ) : (
            <div className="flex flex-col items-center gap-1 px-4 py-6 text-center">
              <Search className="h-5 w-5 text-ink-subtle" />
              <p className="text-sm text-ink-muted">No suggestions found</p>
              <p className="text-xs text-ink-subtle">Press Enter to search everything</p>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
