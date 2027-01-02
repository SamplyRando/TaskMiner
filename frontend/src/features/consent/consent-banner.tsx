import { useEffect, useId, useRef, useState } from "react";
import { Link } from "react-router-dom";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { ConsentSettingsButton } from "@/features/consent/consent-settings-button";
import { formatDate } from "@/lib/format";
import { CONSENT_STORAGE_KEY, useConsentStore } from "@/store/consent-store";

function ConsentChoices() {
  const decide = useConsentStore((state) => state.decide);

  return (
    <div className="grid grid-cols-2 gap-2">
      <Button
        className="min-h-11"
        onClick={() => {
          decide(false);
        }}
        type="button"
        variant="outline"
      >
        Refuser
      </Button>
      <Button
        className="min-h-11"
        onClick={() => {
          decide(true);
        }}
        type="button"
        variant="outline"
      >
        Accepter
      </Button>
    </div>
  );
}

// In document flow, after the primary actions. Never cover a focused control.
export function ConsentNotice() {
  const undecided = useConsentStore((state) => state.decision === null);
  const titleId = useId();
  if (!undecided) return null;

  return (
    <section
      aria-labelledby={titleId}
      className="bg-surface text-foreground mt-6 rounded-xl border px-4 pt-2 pb-4 text-sm"
    >
      <div className="flex flex-wrap items-center justify-between gap-x-2">
        <p className="font-semibold" id={titleId}>
          Cookies publicitaires
        </p>
        <ConsentSettingsButton className="text-brand min-h-10 rounded-sm font-medium underline underline-offset-4">
          Détails
        </ConsentSettingsButton>
      </div>
      <p className="text-muted-foreground mb-3">
        Avec votre accord, Meta et LinkedIn mesurent l’efficacité de nos
        publicités et peuvent utiliser ces données à leurs propres fins
        publicitaires.
      </p>
      <ConsentChoices />
    </section>
  );
}

// Mounted once for preference changes on any route, including the app drawer.
export function ConsentBanner() {
  const decision = useConsentStore((state) => state.decision);
  const isPanelOpen = useConsentStore((state) => state.isPanelOpen);
  const closePanel = useConsentStore((state) => state.closePanel);
  const [announcement, setAnnouncement] = useState("");
  const titleRef = useRef<HTMLHeadingElement>(null);
  const returnFocusRef = useRef<HTMLElement | null>(null);

  // A choice made in another tab applies to this one too.
  useEffect(() => {
    const syncFromStorage = (event: StorageEvent) => {
      if (event.key === CONSENT_STORAGE_KEY) {
        void useConsentStore.persist.rehydrate();
      }
    };
    window.addEventListener("storage", syncFromStorage);
    return () => {
      window.removeEventListener("storage", syncFromStorage);
    };
  }, []);

  useEffect(
    () =>
      useConsentStore.subscribe(({ decision }, previous) => {
        if (decision && decision !== previous.decision) {
          setAnnouncement(
            decision.advertising
              ? "Cookies publicitaires acceptés."
              : "Cookies publicitaires refusés.",
          );
        }
      }),
    [],
  );

  return (
    <>
      <p className="sr-only" role="status">
        {announcement}
      </p>
      <Dialog
        open={isPanelOpen}
        onOpenChange={(open) => {
          if (!open) closePanel();
        }}
      >
        <DialogContent
          onOpenAutoFocus={(event) => {
            event.preventDefault();
            returnFocusRef.current =
              document.activeElement instanceof HTMLElement
                ? document.activeElement
                : null;
            titleRef.current?.focus();
          }}
          onCloseAutoFocus={(event) => {
            event.preventDefault();
            returnFocusRef.current?.focus();
            returnFocusRef.current = null;
          }}
        >
          <DialogTitle
            className="pr-10 outline-none"
            ref={titleRef}
            tabIndex={-1}
          >
            Cookies publicitaires
          </DialogTitle>
          <DialogDescription>
            Avec votre accord, TaskMiner utilise le pixel Meta (Facebook,
            Instagram) et la balise LinkedIn Insight Tag pour mesurer
            l’efficacité de ses publicités&nbsp;: pages consultées, création de
            compte et démarrage d’un abonnement. Ces fournisseurs peuvent aussi
            utiliser les données selon leurs propres finalités publicitaires.
            Sans votre accord, aucun de ces traceurs n’est chargé.
          </DialogDescription>
          {decision ? (
            <p className="text-sm">
              Choix actuel&nbsp;:{" "}
              <span className="font-medium">
                {decision.advertising ? "accepté" : "refusé"}
              </span>{" "}
              le {formatDate(decision.decidedAt)}.
            </p>
          ) : null}
          <p className="text-muted-foreground text-sm leading-relaxed">
            Vous pourrez changer d’avis à tout moment depuis la gestion des
            cookies, accessible sur chaque page.{" "}
            <Link
              className="text-primary rounded-sm font-medium underline underline-offset-4"
              onClick={closePanel}
              to="/privacy#cookies"
            >
              En savoir plus
            </Link>
          </p>
          <ConsentChoices />
        </DialogContent>
      </Dialog>
    </>
  );
}
