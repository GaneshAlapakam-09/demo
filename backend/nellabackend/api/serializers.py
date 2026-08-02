from rest_framework import serializers
from .models import Category, Product, Order, OrderItem
import datetime
from django.utils import timezone

class CategorySerializer(serializers.ModelSerializer):
    class Meta:
        model = Category
        fields = ['id', 'name']

class ProductSerializer(serializers.ModelSerializer):
    class Meta:
        model = Product
        fields = ['id', 'name', 'category', 'price']

class OrderItemSerializer(serializers.ModelSerializer):
    class Meta:
        model = OrderItem
        fields = ['id', 'product_name', 'quantity', 'price']
        
class OrderSerializer(serializers.ModelSerializer):
    items = OrderItemSerializer(many=True, read_only=True)

    class Meta:
        model = Order
        fields = ['id', 'date', 'total_amount', 'payment_mode', 'items']

class OrderSubmissionSerializer(serializers.Serializer):
    items = serializers.ListField(
        child=serializers.DictField()
    )
    total = serializers.DecimalField(max_digits=10, decimal_places=2)
    payment_mode = serializers.CharField(required=False, allow_null=True)
    timestamp = serializers.DateTimeField(required=False)

    def create(self, validated_data):
        items_data = validated_data.pop('items')
        
        order = Order.objects.create(
            total_amount=validated_data.get('total'),
            payment_mode=validated_data.get('payment_mode'),
            date=validated_data.get('timestamp', timezone.now())
        )
        
        for item_data in items_data:
            product_id = item_data.get('product_id')
            quantity = item_data.get('quantity')
            try:
                product = Product.objects.get(id=product_id)
                OrderItem.objects.create(
                    order=order,
                    product=product,
                    quantity=quantity,
                    product_name=product.name,
                    price=product.price
                )
            except Product.DoesNotExist:
                # Fallback if product doesn't exist anymore but was submitted
                pass
                
        return order
