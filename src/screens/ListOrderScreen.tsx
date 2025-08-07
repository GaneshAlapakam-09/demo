import React, { useEffect, useState } from 'react';
import {
  View,
  Text,
  FlatList,
  StyleSheet,
  ActivityIndicator,
  TouchableOpacity,
  RefreshControl,
  ScrollView,
  Platform,
  PermissionsAndroid,
  Alert,
  Modal,
  TouchableWithoutFeedback,
} from 'react-native';
import Icon from 'react-native-vector-icons/FontAwesome';
import {
  format,
  subDays,
  startOfDay,
  endOfDay,
  startOfWeek,
  endOfWeek,
  startOfMonth,
  endOfMonth,
  isWithinInterval,
} from 'date-fns';
import { useNavigation } from '@react-navigation/native';
import { StackNavigationProp } from '@react-navigation/stack';
import { RootStackParamList } from '../navigation/types';
import api from '../api/axios';
import { Colors, Fonts, Sizes } from '../constants/theme';
import RNHTMLtoPDF from 'react-native-html-to-pdf';
import RNFS from 'react-native-fs';
import Share from 'react-native-share';
import DateTimePicker from '@react-native-community/datetimepicker';

type Order = {
  id: number;
  date: string;
  total_amount: number;
  payment_mode: string | null;
  items?: Array<{
    id: number;
    product_name: string;
    quantity: number;
    price: number;
  }>;
};

type FilterOption = 'all' | 'today' | 'yesterday' | 'week' | 'month' | 'sixMonths' | 'custom';
type PaymentModeFilter = 'all' | 'cash' | 'upi';

const ListOrderScreen = () => {
  const navigation = useNavigation<StackNavigationProp<RootStackParamList>>();
  const [orders, setOrders] = useState<Order[]>([]);
  const [filteredOrders, setFilteredOrders] = useState<Order[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [activeFilter, setActiveFilter] = useState<FilterOption>('all');
  const [activePaymentFilter, setActivePaymentFilter] = useState<PaymentModeFilter>('all');
  const [revenueData, setRevenueData] = useState({
    total: 0,
    cash: 0,
    upi: 0,
  });
  const [isExporting, setIsExporting] = useState(false);
  
  // Custom date filter state
  const [showDatePicker, setShowDatePicker] = useState(false);
  const [datePickerMode, setDatePickerMode] = useState<'start' | 'end'>('start');
  const [startDate, setStartDate] = useState<Date>(subDays(new Date(), 7));
  const [endDate, setEndDate] = useState<Date>(new Date());
  const [showCustomDateModal, setShowCustomDateModal] = useState(false);

  // Order details modal state
  const [modalVisible, setModalVisible] = useState(false);
  const [selectedOrder, setSelectedOrder] = useState<Order | null>(null);

  const openModal = (order: Order) => {
    setSelectedOrder(order);
    setModalVisible(true);
  };

  const closeModal = () => {
    setModalVisible(false);
    setSelectedOrder(null);
  };

  const fetchOrders = async () => {
    try {
      setError(null);
      const response = await api.get('/orders');
      setOrders(response.data);
      applyFilters(activeFilter, activePaymentFilter, response.data);
      calculateRevenue(response.data);
    } catch (err) {
      console.error('Failed to fetch orders:', err);
      setError('Failed to load orders. Please try again.');
      setOrders([]);
      setFilteredOrders([]);
      setRevenueData({ total: 0, cash: 0, upi: 0 });
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  };

  const calculateRevenue = (ordersList: Order[]) => {
    let total = 0;
    let cash = 0;
    let upi = 0;

    ordersList.forEach(order => {
      total += order.total_amount;
      if (order.payment_mode?.toLowerCase().includes('cash')) {
        cash += order.total_amount;
      } else if (order.payment_mode?.toLowerCase().includes('upi')) {
        upi += order.total_amount;
      }
    });

    setRevenueData({
      total: parseFloat(total.toFixed(2)),
      cash: parseFloat(cash.toFixed(2)),
      upi: parseFloat(upi.toFixed(2)),
    });
  };

  useEffect(() => {
    fetchOrders();
  }, []);

  const applyFilters = (dateFilter: FilterOption, paymentFilter: PaymentModeFilter, ordersList = orders) => {
    if (!ordersList.length) {
      setFilteredOrders([]);
      return;
    }

    const now = new Date();
    let filtered: Order[] = [];

    // Apply date filter
    switch (dateFilter) {
      case 'today':
        const todayStart = startOfDay(now);
        const todayEnd = endOfDay(now);
        filtered = ordersList.filter(order =>
          isWithinInterval(new Date(order.date), { start: todayStart, end: todayEnd })
        );
        break;
      
      case 'yesterday':
        const yesterdayStart = startOfDay(subDays(now, 1));
        const yesterdayEnd = endOfDay(subDays(now, 1));
        filtered = ordersList.filter(order =>
          isWithinInterval(new Date(order.date), { start: yesterdayStart, end: yesterdayEnd })
        );
        break;
      
      case 'week':
        const weekStart = startOfWeek(now);
        const weekEnd = endOfWeek(now);
        filtered = ordersList.filter(order =>
          isWithinInterval(new Date(order.date), { start: weekStart, end: weekEnd })
        );
        break;
      
      case 'month':
        const monthStart = startOfMonth(now);
        const monthEnd = endOfMonth(now);
        filtered = ordersList.filter(order =>
          isWithinInterval(new Date(order.date), { start: monthStart, end: monthEnd })
        );
        break;
      
      case 'sixMonths':
        const sixMonthsAgo = subDays(now, 180);
        filtered = ordersList.filter(order =>
          new Date(order.date) >= sixMonthsAgo
        );
        break;
      
      case 'custom':
        filtered = ordersList.filter(order =>
          isWithinInterval(new Date(order.date), { 
            start: startOfDay(startDate), 
            end: endOfDay(endDate) 
          })
        );
        break;
      
      default:
        filtered = [...ordersList];
        break;
    }

    // Apply payment mode filter
    if (paymentFilter !== 'all') {
      filtered = filtered.filter(order => {
        const paymentMode = order.payment_mode?.toLowerCase() || '';
        return paymentMode.includes(paymentFilter);
      });
    }

    setFilteredOrders(filtered);
    calculateRevenue(filtered);
  };

  useEffect(() => {
    applyFilters(activeFilter, activePaymentFilter);
  }, [orders, activeFilter, activePaymentFilter, startDate, endDate]);

  const onRefresh = () => {
    setRefreshing(true);
    fetchOrders();
  };

  const requestStoragePermission = async () => {
    if (Platform.OS === 'android') {
      try {
        const granted = await PermissionsAndroid.request(
          PermissionsAndroid.PERMISSIONS.WRITE_EXTERNAL_STORAGE,
          {
            title: 'Storage Permission',
            message: 'App needs access to storage to save PDF files',
            buttonPositive: 'OK',
          }
        );
        return granted === PermissionsAndroid.RESULTS.GRANTED;
      } catch (err) {
        console.warn(err);
        return false;
      }
    }
    return true;
  };

  const generateAndSharePdf = async () => {
    try {
      setIsExporting(true);
      
      const hasPermission = await requestStoragePermission();
      if (!hasPermission) {
        Alert.alert('Permission required', 'Storage permission is needed to generate PDF reports');
        return;
      }

      // Generate HTML content
      let filterDescription = '';
      if (activeFilter === 'custom') {
        filterDescription = `From ${format(startDate, 'dd MMM yyyy')} to ${format(endDate, 'dd MMM yyyy')}`;
      } else {
        filterDescription = activeFilter;
      }

      const htmlContent = `
        <html>
          <head>
            <style>
              body { font-family: Arial; padding: 20px; }
              h1 { color: #333; text-align: center; }
              table { width: 100%; border-collapse: collapse; margin-top: 20px; }
              th, td { border: 1px solid #ddd; padding: 8px; text-align: left; }
              th { background-color: #f2f2f2; }
              .header { margin-bottom: 20px; }
              .filter-info { margin-bottom: 10px; }
              .summary { margin-top: 20px; font-weight: bold; }
              .date_column {min-width : 80px}
            </style>
          </head>
          <body>
            <div class="header">
              <h1>Order Report</h1>
              <div class="filter-info">
                <p><strong>Date Filter:</strong> ${filterDescription}</p>
                <p><strong>Payment Mode:</strong> ${activePaymentFilter === 'all' ? 'All' : activePaymentFilter.toUpperCase()}</p>
              </div>
            </div>
            
            <table>
              <thead>
                <tr>
                  <th>Order ID</th>
                  <th class = "date_column">Date</th>
                  <th>Items</th>
                  <th>Total Amount</th>
                  <th>Payment Mode</th>
                </tr>
              </thead>
              <tbody>
                ${filteredOrders.map(order => `
                  <tr>
                    <td>${order.id}</td>
                    <td>${format(new Date(order.date), 'dd MMM yyyy, hh:mm a')}</td>
                    <td>${order.items?.map(item => `${item.product_name} (x${item.quantity})`).join(', ')}</td>
                    <td>₹${order.total_amount.toFixed(2)}</td>
                    <td>${order.payment_mode || 'Not specified'}</td>
                  </tr>
                `).join('')}
              </tbody>
            </table>
            
            <div class="summary">
              <p>Total Orders: ${filteredOrders.length}</p>
              <p>Total Revenue: ₹${revenueData.total.toFixed(2)}</p>
              <p>Cash Payments: ₹${revenueData.cash.toFixed(2)}</p>
              <p>UPI Payments: ₹${revenueData.upi.toFixed(2)}</p>
            </div>
          </body>
        </html>
      `;

      // Generate PDF
      const options = {
        html: htmlContent,
        fileName: `OrderReport_${Date.now()}`,
        directory: 'Documents',
      };

      const pdf = await RNHTMLtoPDF.convert(options);
      
      if (!pdf.filePath) {
        throw new Error('PDF generation failed');
      }

      // Read file as base64
      const base64Data = await RNFS.readFile(pdf.filePath, 'base64');

      // Share options
      const shareOptions = {
        title: 'Share Order Report',
        message: 'Here is the order report',
        url: `data:application/pdf;base64,${base64Data}`,
        type: 'application/pdf',
        subject: 'Order Report',
      };

      // Try WhatsApp first
      try {
        await Share.shareSingle({
          ...shareOptions,
          social: Share.Social.WHATSAPP,
        });
      } catch (whatsappError) {
        console.log('WhatsApp share failed, trying regular share');
        // Fallback to regular share
        await Share.open(shareOptions);
      }

    } catch (error) {
      console.error('Error sharing PDF:', error);
      Alert.alert('Error', 'Failed to share PDF. Please try again.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleDateChange = (event: any, selectedDate?: Date) => {
    setShowDatePicker(false);
    if (selectedDate) {
      if (datePickerMode === 'start') {
        setStartDate(selectedDate);
      } else {
        setEndDate(selectedDate);
      }
    }
  };

  const showDatepicker = (mode: 'start' | 'end') => {
    setDatePickerMode(mode);
    setShowDatePicker(true);
  };

  const applyCustomDateFilter = () => {
    setActiveFilter('custom');
    setShowCustomDateModal(false);
  };

  const resetCustomDateFilter = () => {
    setStartDate(subDays(new Date(), 7));
    setEndDate(new Date());
    setActiveFilter('all');
    setShowCustomDateModal(false);
  };

  const renderOrderItem = ({ item }: { item: Order }) => {
    const itemCount = item.items?.length || 0;
    const paymentMode = item.payment_mode || 'Not specified';
    
    return (
      <TouchableOpacity 
        style={styles.itemContainer}
        onPress={() => openModal(item)}
      >
        <View style={styles.itemHeader}>
          <Text style={styles.orderNumber}>Order #{item.id}</Text>
          <Text style={styles.orderDate}>
            {format(new Date(item.date), 'dd MMM yyyy, hh:mm a')}
          </Text>
        </View>
        
        {item.items && item.items.length > 0 && (
          <View style={styles.itemsSummary}>
            <Text style={styles.itemsHeader}>Items ({itemCount}):</Text>
            {item.items.slice(0, 3).map((orderItem) => (
              <View key={orderItem.id} style={styles.itemRow}>
                <Text style={styles.itemName}>
                  {orderItem.product_name} (x{orderItem.quantity})
                </Text>
                <Text style={styles.itemPrice}>₹{orderItem.price.toFixed(2)}</Text>
              </View>
            ))}
            {item.items.length > 3 && (
              <Text style={styles.moreItems}>+{item.items.length - 3} more items</Text>
            )}
          </View>
        )}
        
        <View style={styles.itemFooter}>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Total:</Text>
            <Text style={styles.totalAmount}>₹{item.total_amount.toFixed(2)}</Text>
          </View>
          <View style={styles.detailRow}>
            <Text style={styles.detailLabel}>Payment:</Text>
            <Text style={[
              styles.detailValue,
              paymentMode.toLowerCase().includes('cash') && styles.cashPayment,
              paymentMode.toLowerCase().includes('upi') && styles.upiPayment
            ]}>
              {paymentMode}
            </Text>
          </View>
        </View>
      </TouchableOpacity>
    );
  };

  const renderOrderDetailsModal = () => (
    <Modal
      animationType="fade"
      transparent={true}
      visible={modalVisible}
      onRequestClose={closeModal}
    >
      <TouchableWithoutFeedback onPress={closeModal}>
        <View style={styles.modalOverlay} />
      </TouchableWithoutFeedback>
      
      <View style={styles.modalContainer}>
        <View style={styles.modalContent}>
          {selectedOrder && (
            <>
              <View style={styles.modalHeader}>
                <Text style={styles.modalTitle}>Order #{selectedOrder.id}</Text>
                <Text style={styles.modalDate}>
                  {format(new Date(selectedOrder.date), 'dd MMM yyyy, hh:mm a')}
                </Text>
              </View>
              
              <ScrollView style={styles.modalItemsContainer}>
                {selectedOrder.items?.map((item) => (
                  <View key={item.id} style={styles.modalItemRow}>
                    <View style={styles.modalItemInfo}>
                      <Text style={styles.modalItemName}>{item.product_name}</Text>
                      <Text style={styles.modalItemQuantity}>x{item.quantity}</Text>
                    </View>
                    <Text style={styles.modalItemPrice}>₹{(item.price * item.quantity).toFixed(2)}</Text>
                  </View>
                ))}
              </ScrollView>
              
              <View style={styles.modalFooter}>
                <View style={styles.modalTotalRow}>
                  <Text style={styles.modalTotalLabel}>Total:</Text>
                  <Text style={styles.modalTotalAmount}>₹{selectedOrder.total_amount.toFixed(2)}</Text>
                </View>
                <View style={styles.modalPaymentRow}>
                  <Text style={styles.modalPaymentLabel}>Payment Method:</Text>
                  <Text style={[
                    styles.modalPaymentValue,
                    selectedOrder.payment_mode?.toLowerCase().includes('cash') && styles.cashPayment,
                    selectedOrder.payment_mode?.toLowerCase().includes('upi') && styles.upiPayment
                  ]}>
                    {selectedOrder.payment_mode || 'Not specified'}
                  </Text>
                </View>
              </View>
              
              <TouchableOpacity 
                style={styles.closeButton} 
                onPress={closeModal}
              >
                <Text style={styles.closeButtonText}>Close</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      </View>
    </Modal>
  );

  const FilterButton = ({ label, value }: { label: string; value: FilterOption }) => (
    <TouchableOpacity
      style={[
        styles.filterButton,
        activeFilter === value && styles.activeFilterButton
      ]}
      onPress={() => {
        if (value === 'custom') {
          setShowCustomDateModal(true);
        } else {
          setActiveFilter(value);
        }
      }}
    >
      <Text style={[
        styles.filterButtonText,
        activeFilter === value && styles.activeFilterButtonText
      ]}>
        {label}
      </Text>
    </TouchableOpacity>
  );

  const PaymentFilterButton = ({ label, value }: { label: string; value: PaymentModeFilter }) => (
    <TouchableOpacity
      style={[
        styles.paymentFilterButton,
        activePaymentFilter === value && styles.activePaymentFilterButton
      ]}
      onPress={() => setActivePaymentFilter(value)}
    >
      <Text style={[
        styles.paymentFilterButtonText,
        activePaymentFilter === value && styles.activePaymentFilterButtonText
      ]}>
        {label}
      </Text>
    </TouchableOpacity>
  );

  const RevenueCard = ({ title, amount, color }: { title: string; amount: number; color: string }) => (
    <View style={[styles.revenueCard, { borderLeftColor: color }]}>
      <Text style={styles.revenueTitle}>{title}</Text>
      <Text style={styles.revenueAmount}>₹{amount.toFixed(2)}</Text>
    </View>
  );

  if (loading) {
    return (
      <View style={styles.loadingContainer}>
        <ActivityIndicator size="large" color={Colors.primary} />
      </View>
    );
  }

  if (error) {
    return (
      <View style={styles.errorContainer}>
        <Text style={styles.errorText}>{error}</Text>
        <TouchableOpacity onPress={fetchOrders} style={styles.retryButton}>
          <Text style={styles.retryButtonText}>Retry</Text>
        </TouchableOpacity>
      </View>
    );
  }

  return (
    <View style={styles.container}>
      {/* Date Filter */}
      <ScrollView 
        horizontal 
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.filterContainer}
      >
        <FilterButton label="All" value="all" />
        <FilterButton label="Today" value="today" />
        <FilterButton label="Yesterday" value="yesterday" />
        <FilterButton label="This Week" value="week" />
        <FilterButton label="This Month" value="month" />
        <FilterButton label="Last 6 Months" value="sixMonths" />
        <FilterButton label="Custom" value="custom" />
      </ScrollView>

      {/* Payment Mode Filter */}
      <ScrollView 
        horizontal 
        showsHorizontalScrollIndicator={false}
        contentContainerStyle={styles.paymentFilterContainer}
      >
        <PaymentFilterButton label="All Payments" value="all" />
        <PaymentFilterButton label="Cash" value="cash" />
        <PaymentFilterButton label="UPI" value="upi" />
        {/* Export Button */}
      <TouchableOpacity 
        style={styles.exportButton} 
        onPress={generateAndSharePdf}
        disabled={isExporting || filteredOrders.length === 0}
      >
        {isExporting ? (
          <ActivityIndicator size="small" color={Colors.white} />
        ) : (
          <Icon name="whatsapp" size={30} color="#ffffffff" />
          // <Text style={styles.exportButtonText}>Share</Text>
        )}
      </TouchableOpacity>
      </ScrollView>

      {/* Custom Date Range Modal */}
      <Modal
        visible={showCustomDateModal}
        animationType="slide"
        transparent={true}
        onRequestClose={() => setShowCustomDateModal(false)}
      >
        <View style={styles.modalOverlay}>
          <View style={styles.modalContent}>
            <Text style={styles.modalTitle}>Select Date Range</Text>
            
            <View style={styles.dateInputContainer}>
              <Text style={styles.dateLabel}>From:</Text>
              <TouchableOpacity 
                style={styles.dateInput}
                onPress={() => showDatepicker('start')}
              >
                <Text>{format(startDate, 'dd MMM yyyy')}</Text>
              </TouchableOpacity>
            </View>
            
            <View style={styles.dateInputContainer}>
              <Text style={styles.dateLabel}>To:</Text>
              <TouchableOpacity 
                style={styles.dateInput}
                onPress={() => showDatepicker('end')}
              >
                <Text>{format(endDate, 'dd MMM yyyy')}</Text>
              </TouchableOpacity>
            </View>

            {showDatePicker && (
              <DateTimePicker
                value={datePickerMode === 'start' ? startDate : endDate}
                mode="date"
                display="default"
                onChange={handleDateChange}
                maximumDate={new Date()}
              />
            )}

            <View style={styles.modalButtonContainer}>
              <TouchableOpacity 
                style={[styles.modalButton, styles.cancelButton]}
                onPress={resetCustomDateFilter}
              >
                <Text style={styles.cancelButtonText}>Reset</Text>
              </TouchableOpacity>
              
              <TouchableOpacity 
                style={[styles.modalButton, styles.applyButton]}
                onPress={applyCustomDateFilter}
              >
                <Text style={styles.applyButtonText}>Apply</Text>
              </TouchableOpacity>
            </View>
          </View>
        </View>
      </Modal>

      

      <View style={styles.revenueContainer}>
        <RevenueCard title="Total Revenue" amount={revenueData.total} color={Colors.primary} />
        <RevenueCard title="Cash" amount={revenueData.cash} color={Colors.success} />
        <RevenueCard title="UPI" amount={revenueData.upi} color={Colors.secondary} />
      </View>
      
      {filteredOrders.length > 0 ? (
        <FlatList
          data={filteredOrders}
          keyExtractor={(item) => item.id.toString()}
          renderItem={renderOrderItem}
          contentContainerStyle={styles.listContent}
          refreshControl={
            <RefreshControl
              refreshing={refreshing}
              onRefresh={onRefresh}
              colors={[Colors.primary]}
              tintColor={Colors.primary}
            />
          }
          ListFooterComponent={<View style={styles.footer} />}
        />
      ) : (
        <View style={styles.emptyContainer}>
          <Text style={styles.emptyText}>No orders found</Text>
          <Text style={styles.emptySubText}>
            {activeFilter === 'all' 
              ? "You haven't placed any orders yet" 
              : `No orders for this ${activeFilter === 'today' ? 'day' : 
                 activeFilter === 'yesterday' ? 'day' :
                 activeFilter === 'week' ? 'week' : 
                 activeFilter === 'month' ? 'month' : 
                 activeFilter === 'custom' ? 'date range' : 'period'}`}
          </Text>
        </View>
      )}

      {/* Order Details Modal */}
      {renderOrderDetailsModal()}
    </View>
  );
};

const styles = StyleSheet.create({
  container: {
    flex: 1,
    backgroundColor: Colors.background,
    paddingHorizontal: Sizes.padding,
  },
  loadingContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: Colors.background,
  },
  filterContainer: {
    paddingBottom: Sizes.base,
    height:80,
    marginBottom: Sizes.base,
    paddingTop: Sizes.padding,
    paddingRight: Sizes.padding,
  },
  paymentFilterContainer: {
    marginTop : Sizes.base,
    height:80,
    paddingBottom: Sizes.base,
    marginBottom: Sizes.base,
    paddingRight: Sizes.padding,
  },
  filterButton: {
    paddingHorizontal: Sizes.padding,
    paddingVertical: Sizes.base,
    borderRadius: Sizes.radius,
    backgroundColor: Colors.lightGray,
    marginRight: Sizes.base,
    height: 40,
    justifyContent: 'center',
  },
  paymentFilterButton: {
    paddingHorizontal: Sizes.padding,
    paddingVertical: Sizes.base,
    borderRadius: Sizes.radius,
    backgroundColor: Colors.lightGray,
    marginRight: Sizes.base,
    height: 40,
    justifyContent: 'center',
  },
  activeFilterButton: {
    backgroundColor: Colors.primary,
  },
  activePaymentFilterButton: {
    backgroundColor: Colors.secondary,
  },
  filterButtonText: {
    fontSize: Fonts.body.fontSize,
    color: Colors.secondaryText,
  },
  paymentFilterButtonText: {
    fontSize: Fonts.body.fontSize,
    color: Colors.secondaryText,
  },
  activeFilterButtonText: {
    color: Colors.white,
  },
  activePaymentFilterButtonText: {
    color: Colors.white,
  },
  exportButton: {
    backgroundColor: 'green',
    borderRadius: Sizes.radius,
    padding: Sizes.base,
    marginBottom: Sizes.base,
    alignItems: 'center',
    justifyContent: 'center',
    height: 45,
  },
  exportButtonText: {
    fontSize: Fonts.bodyBold.fontSize,
    fontWeight: Fonts.bodyBold.fontWeight,
    color: Colors.white,
  },
  revenueContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: Sizes.padding,
  },
  revenueCard: {
    flex: 1,
    backgroundColor: Colors.white,
    borderRadius: Sizes.radius,
    padding: Sizes.base,
    marginRight: Sizes.base,
    borderLeftWidth: 4,
    shadowColor: Colors.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  revenueTitle: {
    fontSize: Fonts.caption.fontSize,
    color: Colors.secondaryText,
    marginBottom: Sizes.base / 2,
  },
  revenueAmount: {
    fontSize: Fonts.bodyBold.fontSize,
    fontWeight: Fonts.bodyBold.fontWeight,
    color: Colors.primaryText,
  },
  listContent: {
    paddingBottom: Sizes.padding * 2,
  },
  itemContainer: {
    backgroundColor: Colors.white,
    borderRadius: Sizes.radius,
    padding: Sizes.padding,
    marginBottom: Sizes.padding,
    shadowColor: Colors.shadow,
    shadowOffset: { width: 0, height: 2 },
    shadowOpacity: 0.1,
    shadowRadius: 4,
    elevation: 2,
  },
  itemHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    marginBottom: Sizes.base,
  },
  orderNumber: {
    fontSize: Fonts.bodyBold.fontSize,
    fontWeight: Fonts.bodyBold.fontWeight,
    color: Colors.primaryText,
  },
  orderDate: {
    fontSize: Fonts.caption.fontSize,
    fontWeight: Fonts.caption.fontWeight,
    color: Colors.secondaryText,
  },
  itemsSummary: {
    marginBottom: Sizes.base,
  },
  itemsHeader: {
    fontSize: Fonts.body.fontSize,
    fontWeight: Fonts.body.fontWeight,
    color: Colors.primaryText,
    marginBottom: Sizes.base / 2,
  },
  itemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: Sizes.base / 2,
  },
  itemName: {
    fontSize: Fonts.body.fontSize,
    color: Colors.secondaryText,
    flex: 2,
  },
  itemPrice: {
    fontSize: Fonts.body.fontSize,
    color: Colors.primaryText,
    flex: 1,
    textAlign: 'right',
  },
  moreItems: {
    fontSize: Fonts.caption.fontSize,
    color: Colors.secondaryText,
    fontStyle: 'italic',
  },
  itemFooter: {
    marginTop: Sizes.base,
    borderTopWidth: 1,
    borderTopColor: Colors.lightGray,
    paddingTop: Sizes.base,
  },
  detailRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: Sizes.base / 2,
  },
  detailLabel: {
    fontSize: Fonts.body.fontSize,
    color: Colors.secondaryText,
  },
  detailValue: {
    fontSize: Fonts.body.fontSize,
    color: Colors.primaryText,
  },
  cashPayment: {
    color: Colors.success,
  },
  upiPayment: {
    color: Colors.secondary,
  },
  totalAmount: {
    fontSize: Fonts.bodyBold.fontSize,
    fontWeight: Fonts.bodyBold.fontWeight,
    color: Colors.primary,
  },
  footer: {
    height: Sizes.padding * 2,
  },
  emptyContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    paddingBottom: Sizes.padding * 4,
    minHeight:500
  },
  emptyText: {
    fontSize: Fonts.h3.fontSize,
    fontWeight: Fonts.h3.fontWeight,
    color: Colors.primaryText,
    marginBottom: Sizes.base / 2,
  },
  emptySubText: {
    fontSize: Fonts.body.fontSize,
    color: Colors.secondaryText,
  },
  errorContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    padding: Sizes.padding,
  },
  errorText: {
    fontSize: Fonts.body.fontSize,
    color: Colors.danger,
    marginBottom: Sizes.padding,
    textAlign: 'center',
  },
  retryButton: {
    backgroundColor: Colors.primary,
    paddingHorizontal: Sizes.padding * 2,
    paddingVertical: Sizes.base,
    borderRadius: Sizes.radius,
  },
  retryButtonText: {
    fontSize: Fonts.bodyBold.fontSize,
    fontWeight: Fonts.bodyBold.fontWeight,
    color: Colors.white,
  },
  // Custom date filter modal styles
  modalOverlay: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    backgroundColor: 'rgba(0,0,0,0.5)',
  },
  modalContent: {
    width: '80%',
    backgroundColor: '#000',
    borderRadius: Sizes.radius,
    padding: Sizes.padding,
    
  },
  // modalTitle: {
  //   fontSize: Fonts.h4.fontSize,
  //   fontWeight: Fonts.h4.fontWeight,
  //   color: Colors.primaryText,
  //   marginBottom: Sizes.padding,
  //   textAlign: 'center',
  // },
  dateInputContainer: {
    flexDirection: 'row',
    alignItems: 'center',
    marginBottom: Sizes.base,
  },
  dateLabel: {
    width: 60,
    fontSize: Fonts.body.fontSize,
    color: Colors.primaryText,
  },
  dateInput: {
    flex: 1,
    borderWidth: 1,
    borderColor: Colors.lightGray,
    borderRadius: Sizes.radius,
    padding: Sizes.base,
  },
  modalButtonContainer: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginTop: Sizes.padding,
  },
  modalButton: {
    flex: 1,
    padding: Sizes.base,
    borderRadius: Sizes.radius,
    alignItems: 'center',
    justifyContent: 'center',
  },
  cancelButton: {
    backgroundColor: Colors.lightGray,
    marginRight: Sizes.base,
  },
  applyButton: {
    backgroundColor: Colors.primary,
  },
  cancelButtonText: {
    color: Colors.primaryText,
  },
  applyButtonText: {
    color: Colors.white,
  },
  // Order details modal styles
  modalContainer: {
    flex: 1,
    justifyContent: 'center',
    alignItems: 'center',
    position: 'absolute',
    top: 0,
    bottom: 0,
    left: 0,
    right: 0,
  },
  modalHeader: {
    marginBottom: Sizes.padding,
    borderBottomWidth: 1,
    borderBottomColor: Colors.lightGray,
    paddingBottom: Sizes.base,
  },
  modalTitle: {
    fontSize: Fonts.h3.fontSize,
    fontWeight: Fonts.h3.fontWeight,
    color: Colors.primaryText,
    textAlign: 'center',
  },
  modalDate: {
    fontSize: Fonts.body.fontSize,
    color: Colors.secondaryText,
    textAlign: 'center',
    marginTop: Sizes.base / 2,
  },
  modalItemsContainer: {
    maxHeight: 300,
    marginBottom: Sizes.base,
  },
  modalItemRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: Sizes.base,
    borderBottomWidth: 1,
    borderBottomColor: Colors.lightGray,
  },
  modalItemInfo: {
    flex: 2,
  },
  modalItemName: {
    fontSize: Fonts.body.fontSize,
    color: Colors.primaryText,
  },
  modalItemQuantity: {
    fontSize: Fonts.caption.fontSize,
    color: Colors.secondaryText,
  },
  modalItemPrice: {
    flex: 1,
    fontSize: Fonts.body.fontSize,
    color: Colors.primaryText,
    textAlign: 'right',
  },
  modalFooter: {
    marginTop: Sizes.base,
    paddingTop: Sizes.base,
    borderTopWidth: 1,
    borderTopColor: Colors.lightGray,
  },
  modalTotalRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    marginBottom: Sizes.base,
  },
  modalTotalLabel: {
    fontSize: Fonts.bodyBold.fontSize,
    fontWeight: Fonts.bodyBold.fontWeight,
    color: Colors.primaryText,
  },
  modalTotalAmount: {
    fontSize: Fonts.bodyBold.fontSize,
    fontWeight: Fonts.bodyBold.fontWeight,
    color: Colors.primary,
  },
  modalPaymentRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
  },
  modalPaymentLabel: {
    fontSize: Fonts.body.fontSize,
    color: Colors.primaryText,
  },
  modalPaymentValue: {
    fontSize: Fonts.body.fontSize,
    color: Colors.primaryText,
  },
  closeButton: {
    backgroundColor: Colors.primary,
    borderRadius: Sizes.radius,
    padding: Sizes.base,
    marginTop: Sizes.padding,
    alignItems: 'center',
  },
  closeButtonText: {
    fontSize: Fonts.bodyBold.fontSize,
    fontWeight: Fonts.bodyBold.fontWeight,
    color: Colors.white,
  },
});

export default ListOrderScreen;