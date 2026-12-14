import React, { useState, useEffect } from 'react';
import {
  View,
  Text,
  StyleSheet,
  TextInput,
  TouchableOpacity,
  ActivityIndicator,
  ScrollView,
  KeyboardAvoidingView,
  Platform,
  Image,
} from 'react-native';
import { LinearGradient } from 'expo-linear-gradient';
import {
  Lock,
  Cpu,
  Server,
  Eye,
  EyeOff,
  AlertTriangle,
  ArrowRight,
  MonitorCheck,
  ShieldCheck,
} from 'lucide-react-native';
import { kioskColors, kioskShadows, minTouchTarget } from '../theme/kioskTheme';
import { useKioskResponsive } from '../hooks/useKioskResponsive';
import { getDeviceMacAddress } from '../utils/deviceInfo';
import { loginKioskDevice, getSavedServerUrl, DEFAULT_SERVER_URL } from '../services/api';
import { ExcelLogoSvg, SinceLogoSvg } from '../components/SvgLogos';


interface KioskLoginScreenProps {
  onLoginSuccess: (kioskData: any) => void;
  initialErrorMessage?: string | null;
}

const isTV = Platform.isTV;

export const KioskLoginScreen: React.FC<KioskLoginScreenProps> = ({ onLoginSuccess, initialErrorMessage }) => {
  const responsiveMetrics = useKioskResponsive();
  const { isLandscape, scaleFont, scaleSpacing } = responsiveMetrics;

  const [macAddress, setMacAddress] = useState<string>('Detecting MAC...');
  const [deviceSecret, setDeviceSecret] = useState<string>('');
  const [serverUrl, setServerUrl] = useState<string>(DEFAULT_SERVER_URL);
  const [showPassword, setShowPassword] = useState<boolean>(false);
  const [showFullMac, setShowFullMac] = useState<boolean>(false);
  const [showServerConfig, setShowServerConfig] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(initialErrorMessage || null);

  useEffect(() => {
    if (initialErrorMessage) {
      setErrorMessage(initialErrorMessage);
    }
  }, [initialErrorMessage]);

  useEffect(() => {
    // Auto detect MAC Address on mount
    const initDevice = async () => {
      const mac = await getDeviceMacAddress();
      setMacAddress(mac);

      const savedUrl = await getSavedServerUrl();
      setServerUrl(savedUrl);
    };
    initDevice();
  }, []);

  // Format MAC Address with security masking (e.g. 12:34:**:**:**:BC)
  const getDisplayMacAddress = (fullMac: string) => {
    if (!fullMac || fullMac.includes('Detecting')) return fullMac;
    if (showFullMac) return fullMac;

    const parts = fullMac.split(':');
    if (parts.length === 6) {
      return `${parts[0]}:${parts[1]}:**:**:**:${parts[5]}`;
    }
    if (fullMac.length >= 8) {
      return `${fullMac.slice(0, 5)}:**:**:${fullMac.slice(-2)}`;
    }
    return fullMac;
  };

  const handleLogin = async () => {
    setErrorMessage(null);

    if (!deviceSecret.trim()) {
      setErrorMessage('Please enter the Kiosk Device Secret password.');
      return;
    }

    setIsLoading(true);

    // Send the actual full MAC address to backend for authentication
    const result = await loginKioskDevice(macAddress, deviceSecret, serverUrl);

    setIsLoading(false);

    if (result.success && result.data) {
      onLoginSuccess(result.data);
    } else {
      setErrorMessage(result.error || 'Authentication failed. Please check device secret.');
    }
  };

  // ─── Standard Multi-Device Layout (Mobile, Tablet, Kiosk, Android TV) ─────


  // ─── Touch Screen Layout ────────────────────────────────────────────────────
  return (
    <KeyboardAvoidingView
      behavior={Platform.OS === 'ios' ? 'padding' : undefined}
      style={styles.rootContainer}
    >
      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
      >
        <View
          style={[
            styles.cardContainer,
            kioskShadows.card,
            {
              width: isLandscape ? '85%' : '90%',
              maxWidth: isLandscape ? 840 : 520,
              padding: isLandscape ? scaleSpacing(20) : scaleSpacing(28),
            },
          ]}
        >
          {isLandscape ? (
            /* Landscape 2-Column Split Layout - Clean and modern */
            <View style={styles.landscapeRow}>
              {/* Left Column: Branding Logo & Terminal Registration */}
              <View style={styles.landscapeLeftCol}>
                <SinceLogoSvg
                  width={scaleSpacing(90)}
                  height={scaleSpacing(86)}
                  style={{ marginBottom: scaleSpacing(8) }}
                />
                <ExcelLogoSvg
                  width={scaleSpacing(250)}
                  height={scaleSpacing(70)}
                />
                <View style={styles.taglineWrapper}>
                  <Image
                    source={require('../../assets/excel_dedicated_caption_gold.png')}
                    style={{ width: scaleSpacing(220), height: scaleSpacing(22), marginTop: scaleSpacing(6) }}
                    resizeMode="contain"
                  />
                  <Text style={[styles.taglineSubText, { fontSize: scaleFont(11), marginTop: scaleSpacing(4) }]}>
                    Excel Earthing Kiosk App • Authorized Access
                  </Text>
                </View>

                <View style={styles.securityBadge}>
                  <ShieldCheck size={14} color={kioskColors.brandGoldLight} strokeWidth={2.4} />
                  <Text style={styles.securityBadgeText}>SINCE 2006 • ISO 9001:2015 CERTIFIED</Text>
                </View>
              </View>

              {/* Right Column: Inputs & Submit Button */}
              <View style={styles.landscapeRightCol}>
                {errorMessage && (
                  <View style={styles.errorBoxCompact}>
                    <AlertTriangle size={15} color={kioskColors.brandRed} strokeWidth={2.2} />
                    <Text style={styles.errorTextCompact}>{errorMessage}</Text>
                  </View>
                )}

                {/* Field 1: MAC Address (Auto detected) */}
                <View style={styles.fieldGroupCompact}>
                  <View style={styles.labelRow}>
                    <Cpu size={14} color={kioskColors.accentBlue} strokeWidth={2.2} />
                    <Text style={[styles.fieldLabel, { fontSize: scaleFont(11.5) }]}>
                      DEVICE MAC ADDRESS
                    </Text>
                  </View>
                  <View style={styles.readOnlyInputCompact}>
                    <Text style={[styles.macText, { fontSize: scaleFont(14) }]}>
                      {getDisplayMacAddress(macAddress)}
                    </Text>

                    <View style={styles.macControlsRow}>
                      <TouchableOpacity
                        onPress={() => setShowFullMac(!showFullMac)}
                        hitSlop={kioskShadows ? { top: 10, bottom: 10, left: 10, right: 10 } : undefined}
                        style={styles.macToggleBtn}
                        accessibilityLabel="Toggle MAC address visibility"
                      >
                        {showFullMac ? (
                          <EyeOff size={15} color={kioskColors.textSecondary} />
                        ) : (
                          <Eye size={15} color={kioskColors.textSecondary} />
                        )}
                      </TouchableOpacity>

                      <View style={styles.autoDetectedBadge}>
                        <MonitorCheck size={12} color={kioskColors.success} strokeWidth={2.4} />
                        <Text style={styles.autoDetectedText}>AUTO DETECTED</Text>
                      </View>
                    </View>
                  </View>
                </View>

                {/* Field 2: Password */}
                <View style={styles.fieldGroupCompact}>
                  <View style={styles.labelRow}>
                    <Lock size={14} color={kioskColors.accentBlue} strokeWidth={2.2} />
                    <Text style={[styles.fieldLabel, { fontSize: scaleFont(11.5) }]}>
                      KIOSK SECRET PIN / PASSWORD
                    </Text>
                  </View>

                  <View style={styles.inputContainerCompact}>
                    <TextInput
                      value={deviceSecret}
                      onChangeText={setDeviceSecret}
                      placeholder="Enter kiosk secret password..."
                      placeholderTextColor={kioskColors.textLightMuted}
                      secureTextEntry={!showPassword}
                      autoCapitalize="none"
                      autoCorrect={false}
                      returnKeyType="go"
                      onSubmitEditing={handleLogin}
                      focusable={true}
                      accessible={true}
                      accessibilityLabel="Device Secret Password"
                      style={[styles.textInput, { fontSize: scaleFont(14.5) }]}
                    />
                    <TouchableOpacity
                      onPress={() => setShowPassword(!showPassword)}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      focusable={true}
                      accessible={true}
                      accessibilityLabel="Toggle password visibility"
                      style={styles.eyeBtnCompact}
                    >
                      {showPassword ? (
                        <EyeOff size={19} color={kioskColors.textSecondary} />
                      ) : (
                        <Eye size={19} color={kioskColors.textSecondary} />
                      )}
                    </TouchableOpacity>
                  </View>
                </View>

                {/* Optional Server Config */}
                <TouchableOpacity
                  activeOpacity={0.7}
                  onPress={() => setShowServerConfig(!showServerConfig)}
                  hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                  focusable={true}
                  accessible={true}
                  accessibilityLabel="Toggle backend server endpoint settings"
                  style={styles.serverToggleCompact}
                >
                  <Server size={13} color={kioskColors.accentBlue} strokeWidth={2} />
                  <Text numberOfLines={1} style={styles.serverToggleTextCompact}>
                    Server: {serverUrl}
                  </Text>
                </TouchableOpacity>

                {showServerConfig && (
                  <View style={styles.serverConfigContainerCompact}>
                    <Text style={styles.serverLabel}>Django Backend Endpoint URL</Text>
                    <TextInput
                      value={serverUrl}
                      onChangeText={setServerUrl}
                      placeholder="https://excel.byteboot.in"
                      placeholderTextColor={kioskColors.textMuted}
                      autoCapitalize="none"
                      focusable={true}
                      accessible={true}
                      accessibilityLabel="Backend Endpoint URL"
                      style={styles.serverInputCompact}
                    />
                  </View>
                )}

                {/* Submit Action Button */}
                <TouchableOpacity
                  activeOpacity={0.85}
                  onPress={handleLogin}
                  disabled={isLoading}
                  focusable={true}
                  hasTVPreferredFocus={isTV}
                  accessible={true}
                  accessibilityLabel="Authorize and Open Kiosk"
                  style={[styles.submitButton, kioskShadows.glowBlue]}
                >
                  <LinearGradient
                    colors={[kioskColors.brandNavy, kioskColors.accentBlue]}
                    start={{ x: 0, y: 0 }}
                    end={{ x: 1, y: 0 }}
                    style={styles.submitGradientCompact}
                  >
                    {isLoading ? (
                      <ActivityIndicator color="#FFFFFF" size="small" />
                    ) : (
                      <>
                        <Text style={[styles.submitText, { fontSize: scaleFont(15) }]}>
                          AUTHORIZE & LAUNCH
                        </Text>
                        <ArrowRight size={scaleFont(18)} color="#FFFFFF" strokeWidth={2.4} />
                      </>
                    )}
                  </LinearGradient>
                </TouchableOpacity>
              </View>
            </View>

          ) : (
            /* Portrait Stacked Layout */
            <View style={styles.portraitCol}>
              {/* Header Branding with Transparent Official Logo */}
              <View style={styles.brandHeader}>
                <SinceLogoSvg
                  width={scaleSpacing(80)}
                  height={scaleSpacing(76)}
                  style={{ marginBottom: scaleSpacing(6) }}
                />
                <ExcelLogoSvg
                  width={scaleSpacing(260)}
                  height={scaleSpacing(70)}
                />

                <View style={styles.taglineWrapper}>
                  <Image
                    source={require('../../assets/excel_dedicated_caption_gold.png')}
                    style={{ width: scaleSpacing(200), height: scaleSpacing(20), marginTop: scaleSpacing(4) }}
                    resizeMode="contain"
                  />
                  <Text style={[styles.taglineSubText, { fontSize: scaleFont(12), marginTop: scaleSpacing(4) }]}>
                    Excel Earthing Kiosk App • Authorized Access
                  </Text>
                </View>

                <View style={styles.securityBadge}>
                  <ShieldCheck size={14} color={kioskColors.brandGoldLight} strokeWidth={2.4} />
                  <Text style={styles.securityBadgeText}>SINCE 2006 • ISO 9001:2015 CERTIFIED</Text>
                </View>
              </View>

              {/* Error Alert Box */}
              {errorMessage && (
                <View style={styles.errorBox}>
                  <AlertTriangle size={18} color={kioskColors.brandRed} strokeWidth={2.2} />
                  <Text style={styles.errorText}>{errorMessage}</Text>
                </View>
              )}

              {/* Field 1: Hardware MAC Address (Partially Masked) */}
              <View style={styles.fieldGroup}>
                <View style={styles.labelRow}>
                  <Cpu size={14} color={kioskColors.accentBlue} strokeWidth={2.2} />
                  <Text style={[styles.fieldLabel, { fontSize: scaleFont(12.5) }]}>
                    HARDWARE MAC ADDRESS
                  </Text>
                </View>
                <View style={styles.readOnlyInput}>
                  <Text style={[styles.macText, { fontSize: scaleFont(15) }]}>
                    {getDisplayMacAddress(macAddress)}
                  </Text>

                  <View style={styles.macControlsRow}>
                    <TouchableOpacity
                      onPress={() => setShowFullMac(!showFullMac)}
                      hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                      style={styles.macToggleBtn}
                      accessibilityLabel="Toggle MAC visibility"
                    >
                      {showFullMac ? (
                        <EyeOff size={16} color={kioskColors.textSecondary} />
                      ) : (
                        <Eye size={16} color={kioskColors.textSecondary} />
                      )}
                    </TouchableOpacity>

                    <View style={styles.autoDetectedBadge}>
                      <MonitorCheck size={13} color={kioskColors.success} strokeWidth={2.4} />
                      <Text style={styles.autoDetectedText}>AUTO DETECTED</Text>
                    </View>
                  </View>
                </View>
              </View>

              {/* Field 2: Password */}
              <View style={styles.fieldGroup}>
                <View style={styles.labelRow}>
                  <Lock size={14} color={kioskColors.accentBlue} strokeWidth={2.2} />
                  <Text style={[styles.fieldLabel, { fontSize: scaleFont(12.5) }]}>
                    DEVICE SECRET PIN / PASSWORD
                  </Text>
                </View>

                <View style={styles.inputContainer}>
                  <TextInput
                    value={deviceSecret}
                    onChangeText={setDeviceSecret}
                    placeholder="Enter kiosk secret password..."
                    placeholderTextColor={kioskColors.textLightMuted}
                    secureTextEntry={!showPassword}
                    autoCapitalize="none"
                    autoCorrect={false}
                    returnKeyType="go"
                    onSubmitEditing={handleLogin}
                    focusable={true}
                    accessible={true}
                    accessibilityLabel="Device Secret Password"
                    style={[styles.textInput, { fontSize: scaleFont(15.5) }]}
                  />
                  <TouchableOpacity
                    onPress={() => setShowPassword(!showPassword)}
                    hitSlop={{ top: 10, bottom: 10, left: 10, right: 10 }}
                    focusable={true}
                    accessible={true}
                    accessibilityLabel="Toggle password visibility"
                    style={styles.eyeBtn}
                  >
                    {showPassword ? (
                      <EyeOff size={20} color={kioskColors.textSecondary} />
                    ) : (
                      <Eye size={20} color={kioskColors.textSecondary} />
                    )}
                  </TouchableOpacity>
                </View>
              </View>

              {/* Optional Server Configuration */}
              <TouchableOpacity
                activeOpacity={0.7}
                onPress={() => setShowServerConfig(!showServerConfig)}
                hitSlop={{ top: 8, bottom: 8, left: 8, right: 8 }}
                focusable={true}
                accessible={true}
                accessibilityLabel="Toggle backend server endpoint settings"
                style={styles.serverToggle}
              >
                <Server size={14} color={kioskColors.accentBlue} strokeWidth={2} />
                <Text numberOfLines={1} style={styles.serverToggleText}>
                  Backend: {serverUrl}
                </Text>
              </TouchableOpacity>

              {showServerConfig && (
                <View style={styles.serverConfigContainer}>
                  <Text style={styles.serverLabel}>Django Backend Endpoint URL</Text>
                  <TextInput
                    value={serverUrl}
                    onChangeText={setServerUrl}
                    placeholder="https://excel.byteboot.in"
                    placeholderTextColor={kioskColors.textMuted}
                    autoCapitalize="none"
                    focusable={true}
                    accessible={true}
                    accessibilityLabel="Backend Endpoint URL"
                    style={styles.serverInput}
                  />
                </View>
              )}

              {/* Submit Action Button */}
              <TouchableOpacity
                activeOpacity={0.85}
                onPress={handleLogin}
                disabled={isLoading}
                focusable={true}
                accessible={true}
                accessibilityLabel="Authorize and Open Kiosk"
                style={[styles.submitButton, kioskShadows.glowBlue]}
              >
                <LinearGradient
                  colors={[kioskColors.brandNavy, kioskColors.accentBlue]}
                  start={{ x: 0, y: 0 }}
                  end={{ x: 1, y: 0 }}
                  style={styles.submitGradient}
                >
                  {isLoading ? (
                    <ActivityIndicator color="#FFFFFF" size="small" />
                  ) : (
                    <>
                      <Text style={[styles.submitText, { fontSize: scaleFont(16.5) }]}>
                        AUTHORIZE & LAUNCH
                      </Text>
                      <ArrowRight size={scaleFont(20)} color="#FFFFFF" strokeWidth={2.4} />
                    </>
                  )}
                </LinearGradient>
              </TouchableOpacity>
            </View>
          )}

        </View>
      </ScrollView>
    </KeyboardAvoidingView>
  );
};

const styles = StyleSheet.create({
  localStorageBtnCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 8,
    marginTop: 10,
    paddingVertical: 10,
    paddingHorizontal: 12,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
  },
  localStorageBtnTextCompact: {
    color: '#002581',
    fontSize: 12,
    fontWeight: '700',
  },
  localStorageBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    marginTop: 12,
    paddingVertical: 12,
    paddingHorizontal: 16,
    borderRadius: 12,
    borderWidth: 1,
    borderColor: '#CBD5E1',
    backgroundColor: '#F8FAFC',
  },
  localStorageBtnText: {
    color: '#002581',
    fontSize: 13,
    fontWeight: '700',
  },
  rootContainer: {
    flex: 1,
    backgroundColor: '#F8FAFC',
  },
  scrollContent: {
    flexGrow: 1,
    alignItems: 'center',
    justifyContent: 'center',
    paddingVertical: 16,
  },
  cardContainer: {
    backgroundColor: '#FFFFFF',
    borderRadius: 24,
    borderWidth: 1,
    borderColor: '#E2E8F0',
    alignItems: 'stretch',
  },
  /* Landscape Layout Specific Styles */
  landscapeRow: {
    flexDirection: 'row',
    alignItems: 'stretch',
    gap: 24,
  },
  landscapeLeftCol: {
    flex: 1,
    alignItems: 'center',
    justifyContent: 'center',
    alignSelf: 'stretch',
    paddingHorizontal: 20,
    paddingVertical: 24,
    backgroundColor: kioskColors.brandNavy,
    borderRadius: 18,
    borderBottomWidth: 3,
    borderBottomColor: kioskColors.brandGold,
  },
  landscapeLogoImg: {
    width: 250,
    height: 70,
  },
  securityBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginTop: 16,
    paddingHorizontal: 12,
    paddingVertical: 6,
    backgroundColor: 'rgba(244, 173, 33, 0.12)',
    borderRadius: 14,
    borderWidth: 1,
    borderColor: 'rgba(244, 173, 33, 0.45)',
  },
  securityBadgeText: {
    color: kioskColors.brandGoldLight,
    fontSize: 10,
    fontWeight: '800',
    letterSpacing: 0.8,
  },
  landscapeRightCol: {
    flex: 1.2,
    justifyContent: 'center',
  },
  fieldGroupCompact: {
    marginBottom: 12,
  },
  readOnlyInputCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 52,
  },
  macControlsRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
  },
  macToggleBtn: {
    padding: 6,
  },
  inputContainerCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 12,
    paddingHorizontal: 14,
    height: 52,
  },
  eyeBtnCompact: {
    padding: 8,
  },
  serverToggleCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 12,
    paddingVertical: 4,
  },
  serverToggleTextCompact: {
    color: '#002581',
    fontSize: 12,
    fontWeight: '600',
  },
  serverConfigContainerCompact: {
    backgroundColor: '#F8FAFC',
    padding: 12,
    borderRadius: 12,
    marginBottom: 12,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  serverInputCompact: {
    color: '#0F172A',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    fontSize: 12.5,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  submitGradientCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 10,
    minHeight: 52,
    borderRadius: 12,
  },
  errorBoxCompact: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    padding: 8,
    borderRadius: 8,
    marginBottom: 10,
  },
  errorTextCompact: {
    color: '#DC2626',
    fontWeight: '700',
    fontSize: 11,
    flex: 1,
  },

  /* Portrait Layout Specific Styles */
  portraitCol: {
    alignItems: 'stretch',
  },
  brandHeader: {
    alignItems: 'center',
    marginBottom: 20,
    paddingHorizontal: 18,
    paddingVertical: 22,
    backgroundColor: kioskColors.brandNavy,
    borderRadius: 18,
    borderBottomWidth: 3,
    borderBottomColor: kioskColors.brandGold,
  },
  logoImg: {
    width: 260,
    height: 70,
  },
  taglineWrapper: {
    marginTop: 8,
    alignItems: 'center',
  },
  taglineCursiveText: {
    fontFamily: Platform.OS === 'ios' ? 'Helvetica Neue' : 'sans-serif',
    fontWeight: '800',
    color: '#0F172A',
    textAlign: 'center',
    letterSpacing: 0.2,
  },
  taglineSubText: {
    fontFamily: Platform.OS === 'ios' ? 'Helvetica Neue' : 'sans-serif',
    fontWeight: '600',
    color: 'rgba(255, 255, 255, 0.78)',
    textAlign: 'center',
    marginTop: 2,
    letterSpacing: 0.4,
  },
  errorBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    backgroundColor: '#FEE2E2',
    borderWidth: 1,
    borderColor: '#FCA5A5',
    padding: 14,
    borderRadius: 14,
    marginBottom: 20,
  },
  errorText: {
    color: '#DC2626',
    fontWeight: '700',
    flex: 1,
    fontSize: 13,
  },
  fieldGroup: {
    marginBottom: 16,
  },
  labelRow: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    marginBottom: 6,
  },
  fieldLabel: {
        color: '#334155',
    fontWeight: '800',
    letterSpacing: 0.6,
  },
  readOnlyInput: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: '#F8FAFC',
    borderWidth: 1.5,
    borderColor: '#E2E8F0',
    borderRadius: 14,
    paddingHorizontal: 16,
    height: 54,
  },
  macText: {
    color: '#D97706',
    fontWeight: '800',
    letterSpacing: 1,
  },
  autoDetectedBadge: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: '#DCFCE7',
    paddingHorizontal: 9,
    paddingVertical: 5,
    borderRadius: 8,
  },
  autoDetectedText: {
    color: '#16A34A',
    fontSize: 11,
    fontWeight: '800',
  },
  inputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    backgroundColor: '#FFFFFF',
    borderWidth: 1.5,
    borderColor: '#CBD5E1',
    borderRadius: 14,
    paddingHorizontal: 16,
    height: 54,
  },
  textInput: {
    flex: 1,
    color: '#0F172A',
    fontWeight: '600',
  },
  eyeBtn: {
    padding: 8,
  },
  serverToggle: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    alignSelf: 'center',
    marginVertical: 12,
    paddingVertical: 6,
    paddingHorizontal: 12,
    backgroundColor: '#F1F5F9',
    borderRadius: 8,
  },
  serverToggleText: {
    color: '#002581',
    fontSize: 12,
    fontWeight: '700',
  },
  serverConfigContainer: {
    backgroundColor: '#F8FAFC',
    padding: 12,
    borderRadius: 12,
    marginBottom: 16,
    borderWidth: 1,
    borderColor: '#E2E8F0',
  },
  serverLabel: {
    color: '#475569',
    fontSize: 11,
    fontWeight: '700',
    marginBottom: 6,
  },
  serverInput: {
    color: '#0F172A',
    backgroundColor: '#FFFFFF',
    paddingHorizontal: 12,
    paddingVertical: 8,
    borderRadius: 8,
    fontSize: 13,
    borderWidth: 1,
    borderColor: '#CBD5E1',
  },
  submitButton: {
    borderRadius: 14,
    overflow: 'hidden',
    marginTop: 4,
    backgroundColor: '#021663',
  },
  submitGradient: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 12,
    minHeight: minTouchTarget,
  },
  submitText: {
        color: '#FFFFFF',
    fontWeight: '900',
    letterSpacing: 1,
  },
});
