import React, { useRef, useState } from 'react';
import { StyleSheet, Text, TouchableOpacity, View } from 'react-native';
import { Ionicons } from '@expo/vector-icons';
import { Input } from '@/components/ui/Input';
import { ButtonSpinner } from '@/components/ui/ButtonSpinner';
import { isOwnEmail, SELF_INVITE_ERROR } from '@/features/contacts/caregiver-email';
import { colors, fontSizes, fontWeights, radii, spacing } from '@/theme/tokens';

export interface CaregiverDetails {
  name: string;
  email: string;
  phone?: string;
  relationship: string;
}

const RELATIONSHIPS = ['Partner', 'Parent', 'Sibling', 'Sister', 'Brother', 'Friend', 'Child', 'Other'];

interface CaregiverFormProps {
  accountEmail: string | undefined;
  onSubmit: (details: CaregiverDetails) => Promise<void>;
  submitLabel: string;
  submittingLabel?: string;
  submitting: boolean;
  disabled?: boolean;
}

/** Shared by first-time setup and later invitations; the caller owns the save action. */
export function CaregiverForm({ accountEmail, onSubmit, submitLabel, submittingLabel, submitting, disabled = false }: CaregiverFormProps) {
  const inFlight = useRef(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [phone, setPhone] = useState('');
  const [relationship, setRelationship] = useState('');
  const [showRelationships, setShowRelationships] = useState(false);
  const emailError = isOwnEmail(email, accountEmail) ? SELF_INVITE_ERROR : undefined;
  const ready = !emailError && !disabled && !submitting && name.trim().length > 0
    && email.trim().length > 0 && relationship.length > 0;
  const buttonLabel = submitting ? submittingLabel : submitLabel;

  const handleSubmit = async () => {
    if (!ready || inFlight.current) return;
    inFlight.current = true;
    try {
      await onSubmit({ name: name.trim(), email: email.trim(), phone: phone.trim() || undefined, relationship });
    } finally {
      inFlight.current = false;
    }
  };

  return (
    <View style={styles.form}>
      <Input
        label="Name"
        placeholder="Maya Morgan"
        value={name}
        onChangeText={setName}
        textContentType="name"
        editable={!disabled && !submitting}
      />
      <Input
        label="Email"
        placeholder="maya.morgan@email.com"
        keyboardType="email-address"
        autoCapitalize="none"
        value={email}
        error={emailError}
        onChangeText={setEmail}
        textContentType="emailAddress"
        suffix={<Ionicons name="mail-outline" size={18} color={colors.grey[400]} />}
        editable={!disabled && !submitting}
      />
      <Input
        label="Phone number"
        labelRight="(optional)"
        placeholder="Add a phone number"
        keyboardType="phone-pad"
        value={phone}
        onChangeText={setPhone}
        textContentType="telephoneNumber"
        suffix={<Ionicons name="call-outline" size={18} color={colors.grey[400]} />}
        editable={!disabled && !submitting}
      />

      <View style={styles.dropdownContainer}>
        <Text style={styles.dropdownLabel}>Who is this to you?</Text>
        <TouchableOpacity
          style={styles.dropdown}
          onPress={() => setShowRelationships(value => !value)}
          accessibilityRole="button"
          accessibilityLabel="Select relationship"
          accessibilityState={{ disabled: disabled || submitting, expanded: showRelationships }}
          disabled={disabled || submitting}
        >
          <Text style={[styles.dropdownText, relationship ? styles.dropdownSelected : styles.dropdownPlaceholder]}>
            {relationship || 'Choose one'}
          </Text>
        </TouchableOpacity>
        {showRelationships && (
          <View style={styles.pickerList}>
            {RELATIONSHIPS.map(value => (
              <TouchableOpacity
                key={value}
                style={[styles.pickerItem, relationship === value && styles.pickerItemActive]}
                accessibilityRole="button"
                accessibilityLabel={value}
                accessibilityState={{ selected: relationship === value }}
                disabled={disabled || submitting}
                onPress={() => { setRelationship(value); setShowRelationships(false); }}
              >
                <Text style={[styles.pickerItemText, relationship === value && styles.pickerItemTextActive]}>
                  {value}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        )}
      </View>

      <TouchableOpacity
        style={[styles.button, !ready && styles.buttonDisabled]}
        activeOpacity={0.88}
        onPress={() => { void handleSubmit(); }}
        disabled={!ready}
        accessibilityRole="button"
        accessibilityLabel={buttonLabel ?? submitLabel}
        accessibilityState={{ disabled: !ready, busy: submitting }}
      >
        {submitting ? <ButtonSpinner color={colors.white} /> : <Text style={styles.buttonText}>{submitLabel}</Text>}
      </TouchableOpacity>
    </View>
  );
}

const styles = StyleSheet.create({
  form: { gap: spacing[4] },
  dropdownContainer: { gap: spacing[2] },
  dropdownLabel: { fontSize: fontSizes.sm, fontWeight: fontWeights.bold, color: colors.brand[900] },
  dropdown: {
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.white, borderRadius: radii.lg, borderWidth: 1.5,
    borderColor: colors.grey[200], paddingHorizontal: spacing[4], paddingVertical: spacing[4],
  },
  dropdownText: { textAlign: 'center', fontSize: fontSizes.md },
  dropdownPlaceholder: { color: colors.grey[400] },
  dropdownSelected: { color: colors.brand[900], fontWeight: fontWeights.medium },
  pickerList: {
    backgroundColor: colors.white, borderRadius: radii.lg, borderWidth: 1.5,
    borderColor: colors.grey[200], overflow: 'hidden', marginTop: -spacing[2],
  },
  pickerItem: {
    paddingHorizontal: spacing[4], paddingVertical: spacing[4],
    borderBottomWidth: 1, borderBottomColor: colors.grey[100],
  },
  pickerItemActive: { backgroundColor: colors.brand[50] },
  pickerItemText: { fontSize: fontSizes.md, color: colors.brand[900] },
  pickerItemTextActive: { fontWeight: fontWeights.bold, color: colors.brand[700] },
  button: {
    alignItems: 'center', justifyContent: 'center',
    backgroundColor: colors.brand[600], borderRadius: radii.full, minHeight: 56,
    width: '100%', marginTop: spacing[4],
  },
  buttonDisabled: { opacity: 0.5 },
  buttonText: { textAlign: 'center', fontSize: fontSizes.md, fontWeight: fontWeights.bold, color: colors.white },
});
