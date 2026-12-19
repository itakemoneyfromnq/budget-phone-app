import * as SecureStore from 'expo-secure-store';

// The account token lives in the phone's secure keychain.
export const getSecret = (key: string) => SecureStore.getItemAsync(key);
export const setSecret = (key: string, value: string) => SecureStore.setItemAsync(key, value);
export const deleteSecret = (key: string) => SecureStore.deleteItemAsync(key);
