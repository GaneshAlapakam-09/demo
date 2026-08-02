from django.urls import path, include
from rest_framework.routers import DefaultRouter
from . import views

router = DefaultRouter()
router.register(r'categories', views.CategoryViewSet)
router.register(r'products', views.ProductViewSet)
router.register(r'orders', views.OrderViewSet)

urlpatterns = [
    path('', include(router.urls)),
    path('submit-order/', views.submit_order, name='submit-order'),
    path('login', views.login_view, name='login'),
    
    # Custom routes for the frontend
    path('update/product/<int:pk>', views.ProductViewSet.as_view({'put': 'update'}), name='update-product'),
    path('update/product/<int:pk>/', views.ProductViewSet.as_view({'put': 'update'})),
    path('delete/product/<int:pk>', views.ProductViewSet.as_view({'delete': 'destroy'}), name='delete-product'),
    path('delete/product/<int:pk>/', views.ProductViewSet.as_view({'delete': 'destroy'})),
    
    # Dashboard analytics
    path('api/sales/today/', views.sales_today, name='sales_today'),
    path('api/sales/this-month/', views.sales_this_month, name='sales_this_month'),
    path('api/sales/this-year/', views.sales_this_year, name='sales_this_year'),
    path('api/yesterday-sales/', views.yesterday_sales, name='yesterday_sales'),
    path('api/sales/item-hourly/<str:item_name>/', views.item_hourly_sales, name='item_hourly_sales'),
]
