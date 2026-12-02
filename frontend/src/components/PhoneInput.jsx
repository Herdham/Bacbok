import { useRef, useState } from "react";
import CountryPicker from "./CountryPicker.jsx";
import { countryForDial, flagOf, splitInternational } from "../lib/countries.js";

// Telegram-style phone field. Three ways to fill it, all stay in sync:
//   1. pick a country  -> the code fills itself
//   2. type the code   -> the country is detected
//   3. paste a full +234906... number -> both parts are split out
// Calls onChange("+2349060709509") with the clean international number,
// or "" while it is incomplete. A leading 0 on the local number is dropped,
// so 9060709509 and 09060709509 give the same result.
export default function PhoneInput({ onChange }) {
  const [country, setCountry] = useState(null);
  const [dial, setDial] = useState("");
  const [national, setNational] = useState("");
  const [open, setOpen] = useState(false);
  const numberRef = useRef(null);

  function emit(nextDial, nextNational) {
    const local = nextNational.replace(/^0/, "");
    onChange(nextDial && local ? `+${nextDial}${local}` : "");
  }

  function pick(c) {
    setCountry(c);
    setDial(c.dial);
    emit(c.dial, national);
    setOpen(false);
    setTimeout(() => numberRef.current?.focus(), 50); // jump to the number field
  }

  function onCode(e) {
    const d = e.target.value.replace(/\D/g, "").slice(0, 4);
    setDial(d);
    setCountry(countryForDial(d, country));
    emit(d, national);
  }

  function onNumber(e) {
    const raw = e.target.value;
    if (raw.trim().startsWith("+")) {
      const parsed = splitInternational(raw.replace(/\D/g, ""));
      if (parsed) {
        setCountry(parsed.country);
        setDial(parsed.country.dial);
        setNational(parsed.rest);
        emit(parsed.country.dial, parsed.rest);
        return;
      }
    }
    const digits = raw.replace(/\D/g, "").slice(0, 15);
    setNational(digits);
    emit(dial, digits);
  }

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className="flex w-full items-center justify-between rounded-usmo border border-usmo-line bg-usmo-field px-4 py-3 text-left text-sm"
      >
        {country ? (
          <span className="flex items-center gap-3">
            <span className="text-xl">{flagOf(country.iso)}</span>
            {country.name}
          </span>
        ) : (
          <span className="text-usmo-muted">Country</span>
        )}
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="text-usmo-muted">
          <path d="M9 6l6 6-6 6" />
        </svg>
      </button>

      <div className="mt-4 flex items-center rounded-usmo border border-usmo-line bg-usmo-field focus-within:border-usmo-red">
        <span className="pl-4 text-sm">+</span>
        <input
          value={dial}
          onChange={onCode}
          inputMode="numeric"
          placeholder="234"
          aria-label="Country code"
          className="w-14 bg-transparent px-1 py-3 text-sm outline-none placeholder:text-usmo-muted"
        />
        <span className="h-6 w-px bg-usmo-line" />
        <input
          ref={numberRef}
          value={national}
          onChange={onNumber}
          type="tel"
          inputMode="tel"
          autoComplete="tel-national"
          placeholder="Phone number"
          aria-label="Phone number"
          className="min-w-0 flex-1 bg-transparent px-3 py-3 text-sm outline-none placeholder:text-usmo-muted"
        />
      </div>

      {open && <CountryPicker onSelect={pick} onClose={() => setOpen(false)} />}
    </>
  );
}
