from rest_framework import viewsets, status, views
from rest_framework.decorators import api_view
from rest_framework.response import Response
from .models import Category, Product, Order
from .serializers import CategorySerializer, ProductSerializer, OrderSerializer, OrderSubmissionSerializer
from django.contrib.auth import authenticate

class CategoryViewSet(viewsets.ModelViewSet):
    queryset = Category.objects.all()
    serializer_class = CategorySerializer

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        # The frontend expects a list of string names, not objects
        categories = [category.name for category in queryset]
        return Response({'categories': categories})

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        if serializer.is_valid():
            serializer.save()
            return Response({'success': True, 'category': serializer.data}, status=status.HTTP_201_CREATED)
        return Response({'success': False, 'message': 'Invalid data'}, status=status.HTTP_400_BAD_REQUEST)

class ProductViewSet(viewsets.ModelViewSet):
    queryset = Product.objects.all()
    serializer_class = ProductSerializer

    def list(self, request, *args, **kwargs):
        queryset = self.filter_queryset(self.get_queryset())
        serializer = self.get_serializer(queryset, many=True)
        return Response(serializer.data)

    def create(self, request, *args, **kwargs):
        serializer = self.get_serializer(data=request.data)
        if serializer.is_valid():
            serializer.save()
            return Response({'success': True, 'product': serializer.data}, status=status.HTTP_201_CREATED)
        return Response({'success': False, 'message': 'Invalid data'}, status=status.HTTP_400_BAD_REQUEST)


class OrderViewSet(viewsets.ModelViewSet):
    queryset = Order.objects.all().order_by('-date')
    serializer_class = OrderSerializer

@api_view(['POST'])
def submit_order(request):
    serializer = OrderSubmissionSerializer(data=request.data)
    if serializer.is_valid():
        order = serializer.save()
        return Response({'success': True, 'order_id': order.id}, status=status.HTTP_201_CREATED)
    return Response(serializer.errors, status=status.HTTP_400_BAD_REQUEST)

@api_view(['POST'])
def login_view(request):
    username = request.data.get('username')
    password = request.data.get('password')
    user = authenticate(username=username, password=password)
    if user is not None:
        role = 'admin' if user.is_superuser else 'employee'
        return Response({'success': True, 'token': 'fake-token-123', 'role': role}) # Implement proper token auth if needed
    return Response({'success': False, 'message': 'Invalid credentials'}, status=status.HTTP_401_UNAUTHORIZED)

from django.utils import timezone
from django.db.models import Sum, Count, F, ExpressionWrapper, DecimalField
from datetime import timedelta
import calendar

@api_view(['GET'])
def sales_today(request):
    today = timezone.now().date()
    orders = Order.objects.filter(date__date=today)
    
    # Simple hourly grouping in python since SQLite date/time extraction can be tricky across different DBs
    hourly_sales = {str(i).zfill(2): 0 for i in range(24)}
    for order in orders:
        hour_str = order.date.strftime('%H')
        hourly_sales[hour_str] += float(order.total_amount)
        
    labels = list(hourly_sales.keys())
    data = list(hourly_sales.values())
    
    return Response({
        'labels': labels,
        'datasets': [{'data': data}]
    })

@api_view(['GET'])
def sales_this_month(request):
    now = timezone.now()
    _, num_days = calendar.monthrange(now.year, now.month)
    
    orders = Order.objects.filter(date__year=now.year, date__month=now.month)
    
    daily_sales = {str(i): 0 for i in range(1, num_days + 1)}
    for order in orders:
        day_str = str(order.date.day)
        daily_sales[day_str] += float(order.total_amount)
        
    labels = list(daily_sales.keys())
    data = list(daily_sales.values())
    
    return Response({
        'labels': labels,
        'datasets': [{'data': data}]
    })

@api_view(['GET'])
def sales_this_year(request):
    now = timezone.now()
    orders = Order.objects.filter(date__year=now.year)
    
    months = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec']
    monthly_sales = {m: 0 for m in months}
    
    for order in orders:
        month_idx = order.date.month - 1
        month_name = months[month_idx]
        monthly_sales[month_name] += float(order.total_amount)
        
    labels = list(monthly_sales.keys())
    data = list(monthly_sales.values())
    
    return Response({
        'labels': labels,
        'datasets': [{'data': data}]
    })

@api_view(['GET'])
def yesterday_sales(request):
    today = timezone.now().date()
    yesterday = today - timedelta(days=1)
    
    orders = Order.objects.filter(date__date=yesterday)
    
    item_sales_dict = {}
    for order in orders:
        for item in order.items.all():
            name = item.product_name
            if name not in item_sales_dict:
                item_sales_dict[name] = {'item': name, 'total_sales': 0, 'amount': 0}
            item_sales_dict[name]['total_sales'] += item.quantity
            item_sales_dict[name]['amount'] += float(item.price * item.quantity)
            
    result = list(item_sales_dict.values())
    # Sort by amount descending
    result.sort(key=lambda x: x['amount'], reverse=True)
    
    return Response(result)

@api_view(['GET'])
def item_hourly_sales(request, item_name):
    today = timezone.now().date()
    orders = Order.objects.filter(date__date=today, items__product_name__iexact=item_name)
    
    hourly_qty = {str(i).zfill(2): 0 for i in range(24)}
    hourly_amount = {str(i).zfill(2): 0 for i in range(24)}
    
    for order in orders:
        hour_str = order.date.strftime('%H')
        for item in order.items.all():
            if item.product_name.lower() == item_name.lower():
                hourly_qty[hour_str] += item.quantity
                hourly_amount[hour_str] += float(item.price * item.quantity)
                
    labels = list(hourly_qty.keys())
    data_qty = list(hourly_qty.values())
    data_amount = list(hourly_amount.values())
    
    return Response({
        'labels': labels,
        'datasets': [{'data': data_qty}, {'data': data_amount}]
    })
