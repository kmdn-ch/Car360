package ch.kmdn.car360;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(Car360DocumentOcrPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
