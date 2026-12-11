<script setup lang="ts">
import {
    CreateUserInputSchema,
    EmailSchema,
    UpdateUserInputSchema,
    type UserProfile,
    type UserRole,
} from "@lotso-trading/shared";
import { computed, onMounted, reactive, ref } from "vue";
import PasswordStrengthMeter from "../components/PasswordStrengthMeter.vue";
import AppBadge, { type BadgeVariant } from "../components/ui/AppBadge.vue";
import AppConfirmModal from "../components/ui/AppConfirmModal.vue";
import AppEmptyState from "../components/ui/AppEmptyState.vue";
import AppIcon from "../components/ui/AppIcon.vue";
import AppModal from "../components/ui/AppModal.vue";
import AppPageHeader from "../components/ui/AppPageHeader.vue";
import AppSegmentedFilter, { type SegmentedOption } from "../components/ui/AppSegmentedFilter.vue";
import AppToggle from "../components/ui/AppToggle.vue";
import { useAuthStore } from "../stores/use-auth.store.ts";
import { useToastsStore } from "../stores/use-toasts.store.ts";
import { useUsersStore } from "../stores/use-users.store.ts";
import { copyTextToClipboard } from "../utils/clipboard.ts";
import { formatTimestampDateTime } from "../utils/formatters.ts";
import { evaluatePasswordStrength, generateStrongPassword } from "../utils/password-strength.ts";

type RoleFilter = "ALL" | UserRole;

const authStore = useAuthStore();
const usersStore = useUsersStore();
const toastsStore = useToastsStore();

const searchQuery = ref("");
const roleFilter = ref<RoleFilter>("ALL");

const roleFilterOptions = computed<readonly SegmentedOption<RoleFilter>[]>(() => {
    const all = usersStore.users;
    return [
        { value: "ALL", label: "Tous", count: all.length },
        {
            value: "ADMIN",
            label: "ADMIN",
            count: all.filter((u) => u.role === "ADMIN").length,
        },
        {
            value: "OPERATOR",
            label: "OPERATOR",
            count: all.filter((u) => u.role === "OPERATOR").length,
        },
        {
            value: "VIEWER",
            label: "VIEWER",
            count: all.filter((u) => u.role === "VIEWER").length,
        },
    ];
});

const filteredUsers = computed(() => {
    const needle = searchQuery.value.trim().toLowerCase();
    return usersStore.users.filter((u) => {
        if (roleFilter.value !== "ALL" && u.role !== roleFilter.value) {
            return false;
        }
        if (!needle) return true;
        return (
            u.username.toLowerCase().includes(needle) ||
            (u.displayName?.toLowerCase().includes(needle) ?? false) ||
            (u.email?.toLowerCase().includes(needle) ?? false)
        );
    });
});

const activeUsersCount = computed(() => usersStore.users.filter((u) => u.isActive).length);
const twoFactorUsersCount = computed(
    () => usersStore.users.filter((u) => u.twoFactorEnabled).length
);

function getRoleBadgeVariant(role: UserRole): BadgeVariant {
    switch (role) {
        case "ADMIN":
            return "brand";
        case "OPERATOR":
            return "info";
        default:
            return "neutral";
    }
}

function isSelf(user: UserProfile): boolean {
    return authStore.user?.id === user.id;
}

async function handleRefresh(): Promise<void> {
    try {
        await usersStore.fetchUsers();
    } catch {
        // Erreur déjà portée par usersStore.error
    }
}

// --- Création utilisateur ---
const createModalOpen = ref(false);
const createFormError = ref<string | null>(null);
const showCreatePassword = ref(false);
const createForm = reactive({
    username: "",
    displayName: "",
    email: "",
    role: "VIEWER" as UserRole,
    isActive: true,
    password: "",
});

const createPasswordStrength = computed(() =>
    evaluatePasswordStrength(createForm.password, createForm.username)
);

function openCreateModal(): void {
    usersStore.clearError();
    createFormError.value = null;
    createForm.username = "";
    createForm.displayName = "";
    createForm.email = "";
    createForm.role = "VIEWER";
    createForm.isActive = true;
    createForm.password = "";
    showCreatePassword.value = false;
    createModalOpen.value = true;
}

function closeCreateModal(): void {
    if (usersStore.isSubmitting) return;
    createModalOpen.value = false;
    createForm.password = "";
    createFormError.value = null;
}

function handleGenerateCreatePassword(): void {
    createForm.password = generateStrongPassword(16, createForm.username);
    showCreatePassword.value = true;
    createFormError.value = null;
}

async function handleCopyPassword(pwd: string): Promise<void> {
    if (!pwd) return;
    const ok = await copyTextToClipboard(pwd);
    toastsStore.pushToast({
        tone: ok ? "success" : "warning",
        title: ok ? "Mot de passe copié" : "Copie manuelle requise",
        message: ok
            ? "Transmettez ce mot de passe via un canal sécurisé."
            : "Votre navigateur bloque l'accès au presse-papiers.",
    });
}

async function handleCreateSubmit(): Promise<void> {
    createFormError.value = null;
    if (createPasswordStrength.value.containsUsername) {
        createFormError.value = "Le mot de passe ne doit pas contenir le nom d'utilisateur.";
        return;
    }

    const trimmedEmail = createForm.email.trim();
    const trimmedName = createForm.displayName.trim();

    const parsed = CreateUserInputSchema.safeParse({
        username: createForm.username,
        ...(trimmedEmail ? { email: trimmedEmail } : {}),
        ...(trimmedName ? { displayName: trimmedName } : {}),
        password: createForm.password,
        role: createForm.role,
        isActive: createForm.isActive,
    });

    if (!parsed.success) {
        createFormError.value = parsed.error.issues[0]?.message ?? "Formulaire invalide.";
        return;
    }

    try {
        const created = await usersStore.createUser(parsed.data);
        createModalOpen.value = false;
        createForm.password = "";
        toastsStore.pushToast({
            tone: "success",
            title: "Utilisateur créé",
            message: `Le compte @${created.username} (${created.role}) est prêt.`,
        });
    } catch (err: unknown) {
        createFormError.value =
            err instanceof Error ? err.message : "Impossible de créer l'utilisateur.";
    }
}

// --- Édition profil & rôle ---
const editingUser = ref<UserProfile | null>(null);
const editFormError = ref<string | null>(null);
const editForm = reactive({
    displayName: "",
    email: "",
    role: "VIEWER" as UserRole,
    isActive: true,
});

function openEditModal(user: UserProfile): void {
    usersStore.clearError();
    editFormError.value = null;
    editingUser.value = user;
    editForm.displayName = user.displayName ?? "";
    editForm.email = user.email ?? "";
    editForm.role = user.role;
    editForm.isActive = user.isActive;
}

function closeEditModal(): void {
    if (usersStore.isSubmitting) return;
    editingUser.value = null;
    editFormError.value = null;
}

async function handleEditSubmit(): Promise<void> {
    const target = editingUser.value;
    if (!target) return;

    editFormError.value = null;
    const trimmedName = editForm.displayName.trim();
    const trimmedEmail = editForm.email.trim();

    if (trimmedEmail.length > 0) {
        const emailCheck = EmailSchema.safeParse(trimmedEmail);
        if (!emailCheck.success) {
            editFormError.value = emailCheck.error.issues[0]?.message ?? "Email invalide.";
            return;
        }
    }

    const parsed = UpdateUserInputSchema.safeParse({
        displayName: trimmedName.length > 0 ? trimmedName : null,
        email:
            trimmedEmail.length > 0 ? trimmedEmail.toLowerCase() : target.email ? null : undefined,
        role: editForm.role,
        isActive: editForm.isActive,
    });

    if (!parsed.success) {
        editFormError.value = parsed.error.issues[0]?.message ?? "Paramètres invalides.";
        return;
    }

    try {
        const updated = await usersStore.updateUser(target.id, parsed.data);
        if (authStore.user?.id === updated.id) {
            authStore.setUserProfile(updated);
        }
        editingUser.value = null;
        toastsStore.pushToast({
            tone: "success",
            title: "Utilisateur mis à jour",
            message: `Les modifications pour @${updated.username} ont été enregistrées.`,
        });
    } catch (err: unknown) {
        editFormError.value =
            err instanceof Error ? err.message : "Impossible de mettre à jour l'utilisateur.";
    }
}

// --- Activation / Désactivation ---
const userPendingDeactivate = ref<UserProfile | null>(null);

async function handleToggleActive(user: UserProfile, nextActive: boolean): Promise<void> {
    if (isSelf(user) && !nextActive) {
        toastsStore.pushToast({
            tone: "warning",
            title: "Action bloquée",
            message: "Vous ne pouvez pas désactiver votre propre compte connecté.",
        });
        return;
    }

    if (!nextActive) {
        userPendingDeactivate.value = user;
        return;
    }

    try {
        const updated = await usersStore.updateUser(user.id, { isActive: true });
        toastsStore.pushToast({
            tone: "success",
            title: "Compte réactivé",
            message: `Le compte @${updated.username} peut de nouveau se connecter.`,
        });
    } catch (err: unknown) {
        toastsStore.pushToast({
            tone: "error",
            title: "Modification refusée",
            message: err instanceof Error ? err.message : "Erreur inconnue.",
        });
    }
}

function cancelDeactivateUser(): void {
    if (usersStore.isSubmitting) return;
    userPendingDeactivate.value = null;
}

async function executeDeactivateUser(): Promise<void> {
    const target = userPendingDeactivate.value;
    if (!target) return;

    try {
        const updated = await usersStore.updateUser(target.id, { isActive: false });
        userPendingDeactivate.value = null;
        toastsStore.pushToast({
            tone: "warning",
            title: "Compte désactivé",
            message: `@${updated.username} a été désactivé et ses sessions révoquées.`,
        });
    } catch (err: unknown) {
        userPendingDeactivate.value = null;
        toastsStore.pushToast({
            tone: "error",
            title: "Désactivation refusée",
            message: err instanceof Error ? err.message : "Erreur inconnue.",
        });
    }
}

// --- Changement rapide de rôle ---
async function handleInlineRoleChange(user: UserProfile, event: Event): Promise<void> {
    const select = event.target as HTMLSelectElement | null;
    if (!select) return;
    const nextRole = select.value as UserRole;
    if (nextRole === user.role) return;

    if (isSelf(user)) {
        select.value = user.role;
        toastsStore.pushToast({
            tone: "warning",
            title: "Action bloquée",
            message: "Utilisez un autre compte ADMIN pour modifier votre propre rôle.",
        });
        return;
    }

    try {
        const updated = await usersStore.updateUser(user.id, { role: nextRole });
        toastsStore.pushToast({
            tone: "success",
            title: "Rôle modifié",
            message: `@${updated.username} est désormais ${updated.role} (sessions révoquées).`,
        });
    } catch (err: unknown) {
        select.value = user.role;
        toastsStore.pushToast({
            tone: "error",
            title: "Changement de rôle refusé",
            message: err instanceof Error ? err.message : "Erreur inconnue.",
        });
    }
}

// --- Réinitialisation mot de passe ---
const resetPasswordUser = ref<UserProfile | null>(null);
const resetPasswordValue = ref("");
const showResetPassword = ref(false);
const resetPasswordError = ref<string | null>(null);

const resetPasswordStrength = computed(() =>
    evaluatePasswordStrength(resetPasswordValue.value, resetPasswordUser.value?.username)
);

function openResetPasswordModal(user: UserProfile): void {
    usersStore.clearError();
    resetPasswordUser.value = user;
    resetPasswordValue.value = "";
    showResetPassword.value = false;
    resetPasswordError.value = null;
}

function closeResetPasswordModal(): void {
    if (usersStore.isSubmitting) return;
    resetPasswordUser.value = null;
    resetPasswordValue.value = "";
    resetPasswordError.value = null;
}

function handleGenerateResetPassword(): void {
    resetPasswordValue.value = generateStrongPassword(16, resetPasswordUser.value?.username);
    showResetPassword.value = true;
    resetPasswordError.value = null;
}

async function handleResetPasswordSubmit(): Promise<void> {
    const target = resetPasswordUser.value;
    if (!target) return;

    resetPasswordError.value = null;
    if (resetPasswordStrength.value.containsUsername) {
        resetPasswordError.value = "Le mot de passe ne doit pas contenir le nom d'utilisateur.";
        return;
    }

    const parsed = UpdateUserInputSchema.safeParse({
        password: resetPasswordValue.value,
    });
    if (!parsed.success) {
        resetPasswordError.value = parsed.error.issues[0]?.message ?? "Mot de passe non conforme.";
        return;
    }

    try {
        await usersStore.updateUser(target.id, parsed.data);
        resetPasswordUser.value = null;
        resetPasswordValue.value = "";
        toastsStore.pushToast({
            tone: "success",
            title: "Mot de passe réinitialisé",
            message: `Le mot de passe de @${target.username} a été mis à jour et ses sessions révoquées.`,
        });
    } catch (err: unknown) {
        resetPasswordError.value =
            err instanceof Error ? err.message : "Échec de la réinitialisation.";
    }
}

// --- Suppression utilisateur ---
const userPendingDelete = ref<UserProfile | null>(null);

function promptDeleteUser(user: UserProfile): void {
    if (isSelf(user)) {
        toastsStore.pushToast({
            tone: "warning",
            title: "Suppression bloquée",
            message: "Vous ne pouvez pas supprimer votre propre compte connecté.",
        });
        return;
    }
    userPendingDelete.value = user;
}

function cancelDeleteUser(): void {
    if (usersStore.isSubmitting) return;
    userPendingDelete.value = null;
}

async function executeDeleteUser(): Promise<void> {
    const target = userPendingDelete.value;
    if (!target) return;

    try {
        await usersStore.deleteUser(target.id);
        userPendingDelete.value = null;
        toastsStore.pushToast({
            tone: "success",
            title: "Utilisateur supprimé",
            message: `Le compte @${target.username} a été définitivement supprimé.`,
        });
    } catch (err: unknown) {
        userPendingDelete.value = null;
        toastsStore.pushToast({
            tone: "error",
            title: "Suppression refusée",
            message: err instanceof Error ? err.message : "Erreur inconnue.",
        });
    }
}

onMounted(() => {
    void handleRefresh();
});
</script>

<template>
  <div class="space-y-4 sm:space-y-6">
    <AppPageHeader
      title="Gestion des Utilisateurs (RBAC)"
      subtitle="Administrez les comptes, les rôles ADMIN / OPERATOR / VIEWER, les activations et les réinitialisations de mot de passe."
      icon="users"
    >
      <template #badges>
        <AppBadge variant="neutral" size="sm">{{ usersStore.users.length }} compte(s)</AppBadge>
        <AppBadge variant="success" size="sm">{{ activeUsersCount }} actif(s)</AppBadge>
        <AppBadge variant="info" size="sm">{{ twoFactorUsersCount }} avec 2FA</AppBadge>
      </template>

      <template #actions>
        <button
          type="button"
          :disabled="usersStore.isLoading"
          @click="handleRefresh"
          class="px-3 py-2 rounded-xl border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition"
        >
          <AppIcon
            name="refresh-cw"
            :size="14"
            :class="usersStore.isLoading ? 'animate-spin' : ''"
          />
          <span>Actualiser</span>
        </button>

        <button
          type="button"
          @click="openCreateModal"
          class="px-3.5 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer transition shadow-xs"
        >
          <AppIcon name="user-plus" :size="14" />
          <span>Nouvel utilisateur</span>
        </button>
      </template>
    </AppPageHeader>

    <!-- Filtres & Recherche -->
    <div
      class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl p-3.5 sm:p-4 shadow-xs flex flex-col lg:flex-row lg:items-center justify-between gap-3"
    >
      <div class="relative flex-1 max-w-md">
        <AppIcon
          name="search"
          :size="14"
          class="absolute left-3 top-1/2 -translate-y-1/2 text-slate-400 pointer-events-none"
        />
        <input
          v-model="searchQuery"
          type="search"
          aria-label="Rechercher un utilisateur"
          placeholder="Rechercher par identifiant, nom ou email..."
          class="w-full pl-9 pr-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-rose-500/40 focus:border-rose-500 transition"
        />
      </div>

      <div class="overflow-x-auto">
        <AppSegmentedFilter v-model="roleFilter" :options="roleFilterOptions" size="xs" />
      </div>
    </div>

    <div
      v-if="usersStore.error"
      role="alert"
      class="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs text-rose-700 dark:text-rose-300 flex items-center justify-between gap-3"
    >
      <div class="flex items-center gap-2">
        <AppIcon name="alert-triangle" :size="15" class="text-rose-500 shrink-0" />
        <span>{{ usersStore.error }}</span>
      </div>
      <button
        type="button"
        @click="usersStore.clearError()"
        class="text-rose-600 dark:text-rose-300 hover:underline font-semibold cursor-pointer"
      >
        Masquer
      </button>
    </div>

    <!-- Liste / Tableau -->
    <div
      class="bg-white dark:bg-[#121721] border border-slate-200/90 dark:border-slate-800/80 rounded-2xl shadow-xs overflow-hidden"
    >
      <AppEmptyState
        v-if="!usersStore.isLoading && filteredUsers.length === 0"
        title="Aucun utilisateur trouvé"
        description="Aucun compte ne correspond à votre filtre actuel."
        icon="users"
      >
        <template #actions>
          <button
            v-if="searchQuery || roleFilter !== 'ALL'"
            type="button"
            @click="searchQuery = ''; roleFilter = 'ALL'"
            class="px-3.5 py-2 rounded-xl border border-slate-200 dark:border-slate-700 text-xs font-semibold hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer transition"
          >
            Réinitialiser les filtres
          </button>
        </template>
      </AppEmptyState>

      <template v-else>
        <!-- Tableau Desktop -->
        <div class="hidden md:block overflow-x-auto">
          <table class="w-full text-left border-collapse text-xs">
            <thead>
              <tr
                class="border-b border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-[#0B0E14] text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400"
              >
                <th class="py-3 px-4">Utilisateur</th>
                <th class="py-3 px-4">Rôle RBAC</th>
                <th class="py-3 px-4">Statut</th>
                <th class="py-3 px-4">2FA TOTP</th>
                <th class="py-3 px-4">Dernière connexion</th>
                <th class="py-3 px-4 text-right">Actions</th>
              </tr>
            </thead>
            <tbody class="divide-y divide-slate-100 dark:divide-slate-800/80">
              <tr
                v-for="u in filteredUsers"
                :key="u.id"
                class="hover:bg-slate-50/80 dark:hover:bg-white/[0.02] transition"
              >
                <td class="py-3.5 px-4">
                  <div class="flex items-center gap-2 flex-wrap">
                    <span class="font-semibold text-slate-900 dark:text-white">
                      {{ u.displayName || u.username }}
                    </span>
                    <AppBadge v-if="isSelf(u)" variant="indigo" size="xs">Vous</AppBadge>
                  </div>
                  <div class="text-[11px] font-mono text-slate-500 dark:text-slate-400 mt-0.5">
                    @{{ u.username }}
                    <span v-if="u.email" class="text-slate-400"> · {{ u.email }}</span>
                  </div>
                </td>

                <td class="py-3.5 px-4">
                  <div class="flex items-center gap-2">
                    <AppBadge :variant="getRoleBadgeVariant(u.role)" size="xs" rounded="md">
                      {{ u.role }}
                    </AppBadge>
                    <select
                      :value="u.role"
                      :disabled="usersStore.isSubmitting || isSelf(u)"
                      :aria-label="`Rôle pour ${u.username}`"
                      @change="handleInlineRoleChange(u, $event)"
                      class="px-2 py-1 text-[11px] font-mono rounded-lg border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-700 dark:text-slate-200 disabled:opacity-50 cursor-pointer"
                    >
                      <option value="ADMIN">ADMIN</option>
                      <option value="OPERATOR">OPERATOR</option>
                      <option value="VIEWER">VIEWER</option>
                    </select>
                  </div>
                </td>

                <td class="py-3.5 px-4">
                  <div class="flex items-center gap-2">
                    <AppToggle
                      :model-value="u.isActive"
                      size="sm"
                      :disabled="usersStore.isSubmitting || isSelf(u)"
                      :title="isSelf(u) ? 'Impossible de vous désactiver' : 'Activer / Désactiver'"
                      @update:model-value="handleToggleActive(u, $event)"
                    />
                    <span
                      :class="
                        u.isActive
                          ? 'text-emerald-600 dark:text-emerald-400 font-semibold'
                          : 'text-slate-400 font-medium'
                      "
                    >
                      {{ u.isActive ? "Actif" : "Désactivé" }}
                    </span>
                  </div>
                </td>

                <td class="py-3.5 px-4">
                  <AppBadge
                    :variant="u.twoFactorEnabled ? 'success' : 'neutral'"
                    size="xs"
                    :icon="u.twoFactorEnabled ? 'shield-check' : 'shield'"
                  >
                    {{ u.twoFactorEnabled ? "Activée" : "Inactive" }}
                  </AppBadge>
                </td>

                <td class="py-3.5 px-4 font-mono text-[11px] text-slate-500 dark:text-slate-400 tabular-nums">
                  {{ u.lastLoginAt ? formatTimestampDateTime(u.lastLoginAt) : "Jamais" }}
                </td>

                <td class="py-3.5 px-4">
                  <div class="flex items-center justify-end gap-1.5">
                    <button
                      type="button"
                      @click="openEditModal(u)"
                      title="Modifier le profil et le rôle"
                      class="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-slate-600 dark:text-slate-300 cursor-pointer transition"
                    >
                      <AppIcon name="pencil" :size="13" />
                    </button>

                    <button
                      type="button"
                      @click="openResetPasswordModal(u)"
                      title="Réinitialiser le mot de passe"
                      class="p-1.5 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-amber-500/10 hover:border-amber-500/40 text-amber-600 dark:text-amber-400 cursor-pointer transition"
                    >
                      <AppIcon name="key" :size="13" />
                    </button>

                    <button
                      type="button"
                      :disabled="isSelf(u) || usersStore.isSubmitting"
                      @click="promptDeleteUser(u)"
                      :title="
                        isSelf(u)
                          ? 'Impossible de supprimer votre propre compte'
                          : 'Supprimer ce compte'
                      "
                      class="p-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 hover:bg-rose-500/20 disabled:opacity-35 disabled:cursor-not-allowed text-rose-600 dark:text-rose-400 cursor-pointer transition"
                    >
                      <AppIcon name="trash" :size="13" />
                    </button>
                  </div>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        <!-- Cartes Mobile / Tablette -->
        <div class="md:hidden divide-y divide-slate-200 dark:divide-slate-800">
          <div v-for="u in filteredUsers" :key="`card-${u.id}`" class="p-4 space-y-3">
            <div class="flex items-start justify-between gap-2">
              <div class="min-w-0">
                <div class="flex items-center gap-1.5 flex-wrap">
                  <span class="font-bold text-sm text-slate-900 dark:text-white">
                    {{ u.displayName || u.username }}
                  </span>
                  <AppBadge v-if="isSelf(u)" variant="indigo" size="xs">Vous</AppBadge>
                </div>
                <div class="text-[11px] font-mono text-slate-500 dark:text-slate-400 truncate">
                  @{{ u.username }} <span v-if="u.email">· {{ u.email }}</span>
                </div>
              </div>

              <AppBadge :variant="getRoleBadgeVariant(u.role)" size="xs" rounded="md">
                {{ u.role }}
              </AppBadge>
            </div>

            <div class="flex flex-wrap items-center justify-between gap-2 text-xs">
              <div class="flex items-center gap-2">
                <AppToggle
                  :model-value="u.isActive"
                  size="sm"
                  :disabled="usersStore.isSubmitting || isSelf(u)"
                  @update:model-value="handleToggleActive(u, $event)"
                />
                <span class="text-xs font-medium text-slate-600 dark:text-slate-300">
                  {{ u.isActive ? "Actif" : "Désactivé" }}
                </span>
              </div>

              <AppBadge
                :variant="u.twoFactorEnabled ? 'success' : 'neutral'"
                size="xs"
                :icon="u.twoFactorEnabled ? 'shield-check' : 'shield'"
              >
                {{ u.twoFactorEnabled ? "2FA Active" : "2FA Inactive" }}
              </AppBadge>
            </div>

            <div class="text-[11px] font-mono text-slate-400 tabular-nums">
              Dernière connexion : {{ u.lastLoginAt ? formatTimestampDateTime(u.lastLoginAt) : "Jamais" }}
            </div>

            <div class="flex flex-wrap items-center justify-end gap-2 pt-2 border-t border-slate-100 dark:border-slate-800">
              <button
                type="button"
                @click="openEditModal(u)"
                class="px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <AppIcon name="pencil" :size="12" />
                <span>Modifier</span>
              </button>
              <button
                type="button"
                @click="openResetPasswordModal(u)"
                class="px-2.5 py-1.5 rounded-lg border border-amber-500/30 bg-amber-500/10 text-amber-700 dark:text-amber-300 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <AppIcon name="key" :size="12" />
                <span>Mot de passe</span>
              </button>
              <button
                type="button"
                :disabled="isSelf(u) || usersStore.isSubmitting"
                @click="promptDeleteUser(u)"
                class="px-2.5 py-1.5 rounded-lg border border-rose-500/30 bg-rose-500/10 disabled:opacity-40 text-rose-600 dark:text-rose-400 text-xs font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <AppIcon name="trash" :size="12" />
                <span>Supprimer</span>
              </button>
            </div>
          </div>
        </div>
      </template>
    </div>

    <!-- Modale Création Utilisateur -->
    <AppModal
      v-if="createModalOpen"
      title="Créer un utilisateur"
      subtitle="Attribuez un rôle RBAC et un mot de passe fort conforme"
      icon="user-plus"
      max-width-class="max-w-lg"
      @close="closeCreateModal"
    >
      <form @submit.prevent="handleCreateSubmit" class="space-y-3.5">
        <div
          v-if="createFormError"
          role="alert"
          class="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
        >
          {{ createFormError }}
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div class="space-y-1">
            <label
              for="create-user-username"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Identifiant *
            </label>
            <input
              id="create-user-username"
              v-model="createForm.username"
              type="text"
              required
              minlength="3"
              maxlength="32"
              placeholder="operator.dupont"
              class="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white"
            />
          </div>

          <div class="space-y-1">
            <label
              for="create-user-role"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Rôle RBAC *
            </label>
            <select
              id="create-user-role"
              v-model="createForm.role"
              class="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white"
            >
              <option value="VIEWER">VIEWER (Lecture seule)</option>
              <option value="OPERATOR">OPERATOR (Pilotage trading & logs)</option>
              <option value="ADMIN">ADMIN (Accès total + Live + Config)</option>
            </select>
          </div>
        </div>

        <div class="grid grid-cols-1 sm:grid-cols-2 gap-3">
          <div class="space-y-1">
            <label
              for="create-user-display-name"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Nom affiché (optionnel)
            </label>
            <input
              id="create-user-display-name"
              v-model="createForm.displayName"
              type="text"
              maxlength="64"
              placeholder="Jean Dupont"
              class="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white"
            />
          </div>

          <div class="space-y-1">
            <label
              for="create-user-email"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Email (optionnel)
            </label>
            <input
              id="create-user-email"
              v-model="createForm.email"
              type="email"
              maxlength="160"
              placeholder="jean@exemple.com"
              class="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white"
            />
          </div>
        </div>

        <div class="space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <label
              for="create-user-password"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Mot de passe fort *
            </label>
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                @click="handleGenerateCreatePassword"
                class="px-2.5 py-1 rounded-lg bg-blue-600/10 hover:bg-blue-600/20 text-blue-600 dark:text-blue-400 border border-blue-500/30 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition"
              >
                <AppIcon name="dices" :size="12" />
                <span>Générer</span>
              </button>
              <button
                v-if="createForm.password"
                type="button"
                @click="handleCopyPassword(createForm.password)"
                class="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 hover:bg-slate-100 dark:hover:bg-slate-800 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer transition"
              >
                <AppIcon name="copy" :size="12" />
                <span>Copier</span>
              </button>
            </div>
          </div>

          <div class="relative">
            <input
              id="create-user-password"
              v-model="createForm.password"
              :type="showCreatePassword ? 'text' : 'password'"
              autocomplete="new-password"
              required
              placeholder="12+ caractères complexes"
              class="w-full pl-3 pr-10 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white"
            />
            <button
              type="button"
              @click="showCreatePassword = !showCreatePassword"
              aria-label="Afficher ou masquer le mot de passe"
              class="absolute inset-y-0 right-0 px-3 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
            >
              <AppIcon :name="showCreatePassword ? 'eye-off' : 'eye'" :size="14" />
            </button>
          </div>

          <PasswordStrengthMeter :assessment="createPasswordStrength" />
        </div>

        <div class="flex items-center justify-between py-1">
          <span class="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Compte actif dès la création
          </span>
          <AppToggle v-model="createForm.isActive" size="sm" />
        </div>

        <div class="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            @click="closeCreateModal"
            class="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Annuler
          </button>
          <button
            type="submit"
            :disabled="
              usersStore.isSubmitting ||
              !createForm.username.trim() ||
              !createPasswordStrength.isValid
            "
            class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <AppIcon
              v-if="usersStore.isSubmitting"
              name="refresh-cw"
              :size="14"
              class="animate-spin"
            />
            <AppIcon v-else name="user-plus" :size="14" />
            <span>{{ usersStore.isSubmitting ? "Création..." : "Créer l'utilisateur" }}</span>
          </button>
        </div>
      </form>
    </AppModal>

    <!-- Modale Édition Utilisateur -->
    <AppModal
      v-if="editingUser"
      :title="`Modifier @${editingUser.username}`"
      subtitle="Éditez le profil, le rôle RBAC ou l'état d'activation"
      icon="pencil"
      max-width-class="max-w-md"
      @close="closeEditModal"
    >
      <form @submit.prevent="handleEditSubmit" class="space-y-3.5">
        <div
          v-if="editFormError"
          role="alert"
          class="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
        >
          {{ editFormError }}
        </div>

        <div class="space-y-1">
          <label
            for="edit-user-display-name"
            class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Nom affiché
          </label>
          <input
            id="edit-user-display-name"
            v-model="editForm.displayName"
            type="text"
            maxlength="64"
            class="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white"
          />
        </div>

        <div class="space-y-1">
          <label
            for="edit-user-email"
            class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Email
          </label>
          <input
            id="edit-user-email"
            v-model="editForm.email"
            type="email"
            maxlength="160"
            class="w-full px-3 py-2 text-xs rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white"
          />
        </div>

        <div class="space-y-1">
          <label
            for="edit-user-role"
            class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
          >
            Rôle RBAC
          </label>
          <select
            id="edit-user-role"
            v-model="editForm.role"
            :disabled="isSelf(editingUser)"
            class="w-full px-3 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white disabled:opacity-50"
          >
            <option value="ADMIN">ADMIN</option>
            <option value="OPERATOR">OPERATOR</option>
            <option value="VIEWER">VIEWER</option>
          </select>
        </div>

        <div class="flex items-center justify-between py-1">
          <span class="text-xs font-semibold text-slate-700 dark:text-slate-300">
            Compte actif
          </span>
          <AppToggle
            v-model="editForm.isActive"
            size="sm"
            :disabled="isSelf(editingUser)"
          />
        </div>

        <div class="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            @click="closeEditModal"
            class="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Annuler
          </button>
          <button
            type="submit"
            :disabled="usersStore.isSubmitting"
            class="px-4 py-2 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <AppIcon
              v-if="usersStore.isSubmitting"
              name="refresh-cw"
              :size="14"
              class="animate-spin"
            />
            <AppIcon v-else name="save" :size="14" />
            <span>{{ usersStore.isSubmitting ? "Enregistrement..." : "Enregistrer" }}</span>
          </button>
        </div>
      </form>
    </AppModal>

    <!-- Modale Réinitialisation Mot de Passe -->
    <AppModal
      v-if="resetPasswordUser"
      :title="`Réinitialiser le mot de passe de @${resetPasswordUser.username}`"
      subtitle="Définissez un nouveau mot de passe fort"
      icon="key"
      max-width-class="max-w-md"
      @close="closeResetPasswordModal"
    >
      <form @submit.prevent="handleResetPasswordSubmit" class="space-y-3.5">
        <div
          class="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-800 dark:text-amber-200 flex items-start gap-2"
        >
          <AppIcon name="alert-triangle" :size="14" class="text-amber-500 shrink-0 mt-0.5" />
          <span>
            La réinitialisation du mot de passe révoquera immédiatement toutes les sessions actives de cet utilisateur.
          </span>
        </div>

        <div
          v-if="resetPasswordError"
          role="alert"
          class="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs text-rose-700 dark:text-rose-300"
        >
          {{ resetPasswordError }}
        </div>

        <div class="space-y-1.5">
          <div class="flex items-center justify-between gap-2">
            <label
              for="reset-user-password"
              class="block text-xs font-semibold text-slate-700 dark:text-slate-300"
            >
              Nouveau mot de passe *
            </label>
            <div class="flex items-center gap-1.5">
              <button
                type="button"
                @click="handleGenerateResetPassword"
                class="px-2.5 py-1 rounded-lg bg-blue-600/10 hover:bg-blue-600/20 text-blue-600 dark:text-blue-400 border border-blue-500/30 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <AppIcon name="dices" :size="12" />
                <span>Générer</span>
              </button>
              <button
                v-if="resetPasswordValue"
                type="button"
                @click="handleCopyPassword(resetPasswordValue)"
                class="px-2.5 py-1 rounded-lg border border-slate-200 dark:border-slate-700 text-[11px] font-semibold inline-flex items-center gap-1 cursor-pointer"
              >
                <AppIcon name="copy" :size="12" />
                <span>Copier</span>
              </button>
            </div>
          </div>

          <div class="relative">
            <input
              id="reset-user-password"
              v-model="resetPasswordValue"
              :type="showResetPassword ? 'text' : 'password'"
              autocomplete="new-password"
              required
              placeholder="12+ caractères complexes"
              class="w-full pl-3 pr-10 py-2 text-xs font-mono rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-[#0b0f17] text-slate-900 dark:text-white"
            />
            <button
              type="button"
              @click="showResetPassword = !showResetPassword"
              aria-label="Afficher ou masquer le nouveau mot de passe"
              class="absolute inset-y-0 right-0 px-3 text-slate-400 hover:text-slate-700 dark:hover:text-white cursor-pointer"
            >
              <AppIcon :name="showResetPassword ? 'eye-off' : 'eye'" :size="14" />
            </button>
          </div>

          <PasswordStrengthMeter :assessment="resetPasswordStrength" />
        </div>

        <div class="flex items-center justify-end gap-2 pt-3 border-t border-slate-200 dark:border-slate-800">
          <button
            type="button"
            @click="closeResetPasswordModal"
            class="px-3.5 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer"
          >
            Annuler
          </button>
          <button
            type="submit"
            :disabled="usersStore.isSubmitting || !resetPasswordStrength.isValid"
            class="px-4 py-2 rounded-xl bg-amber-500 hover:bg-amber-600 disabled:opacity-50 text-slate-950 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <AppIcon
              v-if="usersStore.isSubmitting"
              name="refresh-cw"
              :size="14"
              class="animate-spin"
            />
            <AppIcon v-else name="key" :size="14" />
            <span>{{ usersStore.isSubmitting ? "Réinitialisation..." : "Appliquer le mot de passe" }}</span>
          </button>
        </div>
      </form>
    </AppModal>

    <!-- Modale Confirmation Désactivation -->
    <AppConfirmModal
      :open="userPendingDeactivate !== null"
      title="Désactiver ce compte utilisateur"
      :message="
        userPendingDeactivate
          ? `Confirmez-vous la désactivation du compte @${userPendingDeactivate.username} ?`
          : ''
      "
      details="Toutes les sessions actives de cet utilisateur seront révoquées et toute nouvelle connexion sera refusée."
      confirm-label="Désactiver le compte"
      tone="warning"
      :loading="usersStore.isSubmitting"
      @cancel="cancelDeactivateUser"
      @close="cancelDeactivateUser"
      @confirm="executeDeactivateUser"
    />

    <!-- Modale Confirmation Suppression -->
    <AppConfirmModal
      :open="userPendingDelete !== null"
      title="Supprimer ce compte utilisateur"
      :message="
        userPendingDelete
          ? `Confirmez-vous la suppression définitive de @${userPendingDelete.username} ?`
          : ''
      "
      details="Cette action est irréversible et révoquera immédiatement toutes ses sessions."
      confirm-label="Supprimer définitivement"
      tone="danger"
      :loading="usersStore.isSubmitting"
      @cancel="cancelDeleteUser"
      @close="cancelDeleteUser"
      @confirm="executeDeleteUser"
    />
  </div>
</template>
