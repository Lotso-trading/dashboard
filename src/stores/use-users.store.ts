import type { CreateUserRawInput, UpdateUserInput, UserProfile } from "@lotso-trading/shared";
import { defineStore } from "pinia";
import { ref } from "vue";
import { api } from "../api/http-client.ts";

export const useUsersStore = defineStore("users", () => {
    const users = ref<UserProfile[]>([]);
    const isLoading = ref(false);
    const isSubmitting = ref(false);
    const error = ref<string | null>(null);

    function clearError(): void {
        error.value = null;
    }

    async function fetchUsers(): Promise<UserProfile[]> {
        isLoading.value = true;
        error.value = null;
        try {
            const list = await api.getUsers();
            users.value = list;
            return list;
        } catch (err: unknown) {
            error.value =
                err instanceof Error ? err.message : "Impossible de charger les utilisateurs.";
            throw err;
        } finally {
            isLoading.value = false;
        }
    }

    async function createUser(input: CreateUserRawInput): Promise<UserProfile> {
        isSubmitting.value = true;
        error.value = null;
        try {
            const created = await api.createUser(input);
            const idx = users.value.findIndex((u) => u.id === created.id);
            if (idx !== -1) {
                const next = [...users.value];
                next[idx] = created;
                users.value = next;
            } else {
                users.value = [...users.value, created];
            }
            return created;
        } catch (err: unknown) {
            error.value = err instanceof Error ? err.message : "Impossible de créer l'utilisateur.";
            throw err;
        } finally {
            isSubmitting.value = false;
        }
    }

    async function updateUser(id: string, input: UpdateUserInput): Promise<UserProfile> {
        isSubmitting.value = true;
        error.value = null;
        try {
            const updated = await api.updateUser(id, input);
            const idx = users.value.findIndex((u) => u.id === id);
            if (idx !== -1) {
                const next = [...users.value];
                next[idx] = updated;
                users.value = next;
            } else {
                users.value = [...users.value, updated];
            }
            return updated;
        } catch (err: unknown) {
            error.value =
                err instanceof Error ? err.message : "Impossible de mettre à jour l'utilisateur.";
            throw err;
        } finally {
            isSubmitting.value = false;
        }
    }

    async function deleteUser(id: string): Promise<{ deleted: true; id: string }> {
        isSubmitting.value = true;
        error.value = null;
        try {
            const res = await api.deleteUser(id);
            users.value = users.value.filter((u) => u.id !== id);
            return res;
        } catch (err: unknown) {
            error.value =
                err instanceof Error ? err.message : "Impossible de supprimer l'utilisateur.";
            throw err;
        } finally {
            isSubmitting.value = false;
        }
    }

    return {
        users,
        isLoading,
        isSubmitting,
        error,
        clearError,
        fetchUsers,
        createUser,
        updateUser,
        deleteUser,
    };
});
