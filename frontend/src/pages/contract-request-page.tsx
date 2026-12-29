import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation } from "@tanstack/react-query";
import { useEffect, useRef, useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useLocation } from "react-router-dom";
import { z } from "zod";

import { ApiError } from "@/api/client";
import { submitContractRequest } from "@/api/billing";
import { PublicLegalDocument } from "@/components/legal/public-legal-document";
import { Button } from "@/components/ui/button";
import { FormField } from "@/features/auth/components/form-field";
import { formatDate, formatDateTime } from "@/lib/format";
import { useAuthStore } from "@/store/auth-store";
import type { ContractRequestKind } from "@/types/billing";

const requestSchema = z.object({
  email: z.email("Saisissez une adresse e-mail valide."),
  full_name: z.string().trim().min(1, "Indiquez votre nom.").max(255),
  reference: z
    .string()
    .trim()
    .regex(
      /^TM(?:[\s-]*[0-9A-Z]){12}$/i,
      "La référence ressemble à TM-XXXX-XXXX-XXXX.",
    ),
});

type RequestValues = z.infer<typeof requestSchema>;

/** The button wordings come from the consumer code: do not rephrase them. */
const content = {
  termination: {
    confirm: "Notifier la résiliation",
    description:
      "Votre abonnement s’arrête à la fin du mois déjà payé, sans remboursement de ce mois. Vous gardez l’accès Pro jusque-là.",
    other: {
      label: "Renoncer au contrat ici",
      text: "Vous êtes un consommateur et avez souscrit il y a moins de 14 jours ? La rétractation ouvre droit à un remboursement.",
      to: "/retractation",
    },
    receipt: "Votre résiliation est enregistrée",
    statement: "Je notifie la résiliation du contrat désigné ci-dessous.",
    title: "Résilier votre contrat",
  },
  withdrawal: {
    confirm: "Confirmer la rétractation",
    description:
      "Si vous êtes un consommateur, vous pouvez changer d’avis dans les 14 jours qui suivent la souscription, sans vous justifier. L’accès Pro s’arrête aussitôt et vous êtes remboursé, moins la part correspondant aux jours déjà fournis.",
    other: {
      label: "Résilier votre contrat",
      text: "Le délai de 14 jours est passé ? Vous pouvez arrêter l’abonnement à la fin du mois payé.",
      to: "/resiliation",
    },
    receipt: "Votre rétractation est enregistrée",
    statement: "Je notifie ma rétractation du contrat désigné ci-dessous.",
    title: "Renoncer au contrat ici",
  },
} as const;

const getErrorMessage = (error: unknown): string => {
  const detail =
    error instanceof ApiError
      ? (error.details as { detail?: { code?: string } } | undefined)?.detail
      : undefined;
  switch (detail?.code) {
    case "contract_not_found":
      return "Aucun contrat ne correspond à cette référence. Vérifiez-la dans votre e-mail de confirmation, ou écrivez à hello@taskminer.app : votre demande sera prise en compte.";
    case "withdrawal_period_over":
      return "Le délai de rétractation de ce contrat est terminé. Vous pouvez toujours le résilier.";
    case "contract_ended":
      return "Ce contrat a déjà pris fin : il n’y a plus rien à résilier.";
    default:
      return "Votre demande n’a pas pu être enregistrée. Réessayez, ou écrivez à hello@taskminer.app pour qu’elle soit prise en compte dès aujourd’hui.";
  }
};

const linkClass =
  "text-foreground font-medium underline underline-offset-4 hover:no-underline";

export function ContractRequestPage({ kind }: { kind: ContractRequestKind }) {
  const { hash } = useLocation();
  const currentUser = useAuthStore((state) => state.currentUser);
  const [declaration, setDeclaration] = useState<RequestValues | null>(null);
  const stepHeading = useRef<HTMLHeadingElement>(null);
  const text = content[kind];
  const submission = useMutation({
    mutationFn: (values: RequestValues) => submitContractRequest(kind, values),
    retry: false,
  });
  const {
    formState: { errors },
    handleSubmit,
    register,
  } = useForm<RequestValues>({
    defaultValues: {
      email: currentUser?.email ?? "",
      full_name: currentUser?.full_name ?? "",
      reference: hash.slice(1),
    },
    resolver: zodResolver(requestSchema),
  });

  const receipt = submission.data;
  const hasReceipt = receipt !== undefined;
  // Each step replaces the previous one: bring keyboard and reader users along.
  useEffect(() => {
    if (declaration !== null || hasReceipt) stepHeading.current?.focus();
  }, [declaration, hasReceipt]);

  return (
    <PublicLegalDocument
      description={text.description}
      eyebrow="Abonnement TaskMiner Pro"
      title={text.title}
    >
      <div className="max-w-xl space-y-8">
        {receipt ? (
          <section className="space-y-4" role="status">
            <h2
              className="text-section-title outline-none"
              ref={stepHeading}
              tabIndex={-1}
            >
              {text.receipt}
            </h2>
            <p>
              Contrat {receipt.reference}, espace de travail «&nbsp;
              {receipt.workspace_name}&nbsp;», demande reçue le{" "}
              {formatDateTime(receipt.submitted_at)}.
            </p>
            <p>
              {kind === "withdrawal"
                ? "Votre remboursement intervient au plus tard 14 jours après cette demande. Vos projets sont conservés, dans les limites de l’offre gratuite."
                : receipt.effective_at === null
                  ? "L’accès Pro reste ouvert jusqu’à la fin du mois payé. Vos projets sont conservés."
                  : `L’accès Pro reste ouvert jusqu’au ${formatDate(receipt.effective_at)}. Vos projets sont conservés.`}
            </p>
            <p className="text-muted-foreground">
              {receipt.acknowledgement_sent
                ? `Un accusé de réception a été envoyé à ${receipt.email}. Conservez-le.`
                : `L’accusé de réception sera envoyé à ${receipt.email} dès que possible. En attendant, conservez une copie de cette page.`}
            </p>
          </section>
        ) : declaration ? (
          <section className="space-y-5">
            <h2
              className="text-section-title outline-none"
              ref={stepHeading}
              tabIndex={-1}
            >
              Vérifiez votre demande
            </h2>
            <div className="bg-surface-sunken rounded-card space-y-4 border p-4 sm:p-5">
              <p className="font-medium">«&nbsp;{text.statement}&nbsp;»</p>
              <dl className="grid gap-x-6 gap-y-2 text-sm sm:grid-cols-[auto_1fr]">
                <dt className="text-muted-foreground">Contrat</dt>
                <dd className="break-words">
                  TaskMiner Pro, {declaration.reference.toUpperCase()}
                </dd>
                <dt className="text-muted-foreground">Nom</dt>
                <dd className="break-words">{declaration.full_name}</dd>
                <dt className="text-muted-foreground">Accusé de réception</dt>
                <dd className="break-words">{declaration.email}</dd>
                {kind === "termination" ? (
                  <>
                    <dt className="text-muted-foreground">Date de fin</dt>
                    <dd>À la fin du mois déjà payé</dd>
                  </>
                ) : null}
              </dl>
            </div>
            {submission.error ? (
              <p className="text-destructive text-sm" role="alert">
                {getErrorMessage(submission.error)}
              </p>
            ) : null}
            <div className="flex flex-col-reverse gap-3 sm:flex-row">
              <Button
                disabled={submission.isPending}
                onClick={() => {
                  submission.reset();
                  setDeclaration(null);
                }}
                size="lg"
                type="button"
                variant="ghost"
              >
                Modifier
              </Button>
              <Button
                isLoading={submission.isPending}
                loadingLabel="Envoi en cours"
                onClick={() => {
                  submission.mutate(declaration);
                }}
                size="lg"
                type="button"
              >
                {text.confirm}
              </Button>
            </div>
          </section>
        ) : (
          <form
            className="space-y-5"
            noValidate
            onSubmit={(event) => {
              void handleSubmit(setDeclaration)(event);
            }}
          >
            <FormField
              autoComplete="name"
              error={errors.full_name?.message}
              id="contract-full-name"
              label="Votre nom"
              {...register("full_name")}
            />
            <div className="space-y-2">
              <FormField
                autoCapitalize="characters"
                autoComplete="off"
                error={errors.reference?.message}
                id="contract-reference"
                label="Référence du contrat"
                placeholder="TM-XXXX-XXXX-XXXX"
                spellCheck={false}
                {...register("reference")}
              />
              <p className="text-muted-foreground text-sm">
                Elle figure dans votre e-mail de confirmation et sur la page
                Abonnement.
              </p>
            </div>
            <FormField
              autoComplete="email"
              error={errors.email?.message}
              id="contract-email"
              label="E-mail où recevoir l’accusé de réception"
              type="email"
              {...register("email")}
            />
            <Button size="lg" type="submit">
              Continuer
            </Button>
            <p className="text-muted-foreground text-sm">
              Vous vérifierez votre demande avant de l’envoyer.
            </p>
          </form>
        )}

        {receipt ? null : (
          <div className="text-muted-foreground space-y-2 border-t pt-6 text-sm leading-6">
            <p>
              {text.other.text}{" "}
              <Link className={linkClass} to={`${text.other.to}${hash}`}>
                {text.other.label}
              </Link>
            </p>
            <p>
              Sans référence, ou si vous préférez, écrivez à{" "}
              <a className={linkClass} href="mailto:hello@taskminer.app">
                hello@taskminer.app
              </a>{" "}
              en indiquant l’adresse e-mail de votre compte.{" "}
              <Link
                className={linkClass}
                to={
                  kind === "withdrawal"
                    ? "/terms#retractation"
                    : "/terms#resiliation"
                }
              >
                Lire les conditions
              </Link>
            </p>
          </div>
        )}
      </div>
    </PublicLegalDocument>
  );
}
